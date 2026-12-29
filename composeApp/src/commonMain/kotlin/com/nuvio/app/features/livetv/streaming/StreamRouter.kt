package com.nuvio.app.features.livetv.streaming

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

/**
 * Resolves a channel's playlist-supplied sources into one playable source.
 *
 * Responsibilities kept here (and only here, so Android/desktop/web share one policy):
 *  - candidate ordering by measured source health (primary first on ties)
 *  - format detection and platform validation behind [StreamValidator]
 *  - bounded retries with exponential backoff and jitter for transient failures
 *  - permanent-invalid marking so dead sources are never retried again
 *  - a short-lived route cache so re-selecting a channel skips re-discovery
 *
 * The router never invents sources: candidates come only from the channel's own
 * stream URL plus alternates the playlist/provider supplied.
 */
class StreamRouter(
    private val validator: StreamValidator,
    private val healthStore: SourceHealthStore = InMemorySourceHealthStore(),
    private val policy: StreamRouterPolicy = StreamRouterPolicy(),
    private val nowMs: () -> Long = ::monotonicMs,
    private val sleep: suspend (Long) -> Unit = { delay(it) },
    private val jitter: (Long) -> Long = { bound -> if (bound <= 0L) 0L else (nowMs() % (bound + 1)) },
) {
    private data class CachedRoute(
        val source: StreamSource,
        val format: StreamFormat,
        val atMs: Long,
    )

    private val routeCache = mutableMapOf<String, CachedRoute>()

    /** Orders candidates: best measured health first, primary first on ties. */
    fun orderCandidates(sources: List<StreamSource>): List<StreamSource> =
        sources
            .filter { it.url.isNotBlank() }
            .distinctBy { it.url }
            .take(policy.maxSourcesPerChannel)
            .sortedWith(
                compareByDescending<StreamSource> { healthStore.get(it.url).score }
                    .thenByDescending { it.isPrimary },
            )

    suspend fun route(channelId: String, sources: List<StreamSource>): RouteResult {
        val candidates = orderCandidates(sources)
        if (candidates.isEmpty()) {
            return RouteResult.Failed(channelId, "no sources supplied by playlist", attempts = 0)
        }

        val cached = routeCache[channelId]
        if (cached != null && nowMs() - cached.atMs <= policy.routeCacheTtlMs &&
            candidates.any { it.url == cached.source.url } &&
            !healthStore.get(cached.source.url).permanentlyInvalid
        ) {
            return RouteResult.Routed(
                channelId = channelId,
                source = cached.source,
                format = cached.format,
                attempts = 0,
                fromCache = true,
                resolveMs = 0L,
            )
        }

        var totalAttempts = 0
        var lastReason = "no source validated"

        for (source in candidates) {
            val health = healthStore.get(source.url)
            if (health.permanentlyInvalid) {
                lastReason = "all sources permanently invalid"
                continue
            }

            var attempt = 0
            while (attempt < policy.maxAttemptsPerSource) {
                attempt += 1
                totalAttempts += 1
                val startedAt = nowMs()
                val validation = try {
                    validator.validate(source)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    StreamValidation.Retryable(error.message ?: "validation threw")
                }
                val elapsed = (nowMs() - startedAt).coerceAtLeast(0L)

                when (validation) {
                    is StreamValidation.Valid -> {
                        healthStore.recordSuccess(source.url, elapsed, nowMs())
                        routeCache[channelId] = CachedRoute(source, validation.format, nowMs())
                        return RouteResult.Routed(
                            channelId = channelId,
                            source = source,
                            format = validation.format,
                            attempts = totalAttempts,
                            fromCache = false,
                            resolveMs = elapsed,
                        )
                    }

                    is StreamValidation.Permanent -> {
                        healthStore.markPermanentlyInvalid(source.url, nowMs())
                        lastReason = validation.reason
                        break // never retry a permanently invalid source
                    }

                    is StreamValidation.Retryable -> {
                        healthStore.recordFailure(source.url, nowMs())
                        lastReason = validation.reason
                        if (attempt < policy.maxAttemptsPerSource) {
                            sleep(backoffMs(attempt))
                        }
                    }
                }
            }
        }

        return RouteResult.Failed(channelId, lastReason, attempts = totalAttempts)
    }

    /** Exponential backoff with bounded jitter: base * 2^(attempt-1), capped, plus jitter. */
    fun backoffMs(attempt: Int): Long {
        val exponent = (attempt - 1).coerceIn(0, 10)
        val raw = policy.baseBackoffMs shl exponent
        val capped = raw.coerceAtMost(policy.maxBackoffMs)
        return capped + jitter(policy.jitterMs).coerceIn(0L, policy.jitterMs)
    }

    /**
     * Records a real playback outcome for a source the router handed out. A failed
     * playback also drops the cached route so the next selection re-resolves.
     */
    fun recordPlaybackOutcome(url: String, success: Boolean, atMs: Long, permanent: Boolean = false) {
        if (success) {
            healthStore.recordSuccess(url, 0L, atMs)
        } else if (permanent) {
            healthStore.markPermanentlyInvalid(url, atMs)
        } else {
            healthStore.recordFailure(url, atMs)
        }
        // Either outcome changes how this source ranks, so any cached decision that
        // picked it must be re-evaluated on the next selection.
        routeCache.entries.removeAll { it.value.source.url == url }
    }

    fun invalidate(channelId: String) {
        routeCache.remove(channelId)
    }

    fun clearCache() {
        routeCache.clear()
    }
}
