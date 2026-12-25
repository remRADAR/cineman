package com.nuvio.app.features.livetv.streaming

import com.nuvio.app.features.livetv.LiveTvChannel

/** Container formats the router can recognise from a source URL. */
enum class StreamFormat { HLS, DASH, PROGRESSIVE, UNKNOWN }

/** A single playable endpoint. Alternates are only ever supplied by the playlist/provider. */
data class StreamSource(
    val url: String,
    val headers: Map<String, String> = emptyMap(),
    val label: String? = null,
    val isPrimary: Boolean = false,
)

/** Result of probing one source. */
sealed interface StreamValidation {
    data class Valid(val format: StreamFormat) : StreamValidation
    /** Transient failure (timeout, 5xx, DNS): may be retried with backoff. */
    data class Retryable(val reason: String) : StreamValidation
    /** The source will not work (404, 403, malformed manifest): never retried. */
    data class Permanent(val reason: String) : StreamValidation
}

/** Platform-specific probe. Implementations must not invent sources or bypass provider rules. */
fun interface StreamValidator {
    suspend fun validate(source: StreamSource): StreamValidation
}

/** Observed health of one source URL. */
data class SourceHealth(
    val successes: Int = 0,
    val failures: Int = 0,
    val consecutiveFailures: Int = 0,
    val lastSuccessAtMs: Long = 0L,
    val lastFailureAtMs: Long = 0L,
    val lastResolveMs: Long = 0L,
    val permanentlyInvalid: Boolean = false,
) {
    /**
     * Higher is better. Successful sources rank above untried ones, untried above
     * failing ones, and permanently invalid sources are excluded by the router.
     */
    val score: Double
        get() = when {
            permanentlyInvalid -> Double.NEGATIVE_INFINITY
            // A recent failure (consecutiveFailures > 0) demotes the source below an
            // untried one, but never marks it permanently invalid: a later success
            // resets consecutiveFailures and restores it.
            consecutiveFailures > 0 -> -consecutiveFailures.toDouble()
            successes == 0 && failures == 0 -> 0.0
            else -> successes.toDouble() / (successes + failures).toDouble()
        }
}

interface SourceHealthStore {
    fun get(url: String): SourceHealth
    fun recordSuccess(url: String, resolveMs: Long, atMs: Long): SourceHealth
    fun recordFailure(url: String, atMs: Long): SourceHealth
    fun markPermanentlyInvalid(url: String, atMs: Long): SourceHealth
    fun snapshot(): Map<String, SourceHealth>
}

class InMemorySourceHealthStore : SourceHealthStore {
    private val entries = mutableMapOf<String, SourceHealth>()

    override fun get(url: String): SourceHealth = entries[url] ?: SourceHealth()

    override fun recordSuccess(url: String, resolveMs: Long, atMs: Long): SourceHealth {
        val current = get(url)
        val next = current.copy(
            successes = current.successes + 1,
            consecutiveFailures = 0,
            lastSuccessAtMs = atMs,
            lastResolveMs = resolveMs,
            permanentlyInvalid = false,
        )
        entries[url] = next
        return next
    }

    override fun recordFailure(url: String, atMs: Long): SourceHealth {
        val current = get(url)
        val next = current.copy(
            failures = current.failures + 1,
            consecutiveFailures = current.consecutiveFailures + 1,
            lastFailureAtMs = atMs,
        )
        entries[url] = next
        return next
    }

    override fun markPermanentlyInvalid(url: String, atMs: Long): SourceHealth {
        val current = get(url)
        val next = current.copy(
            failures = current.failures + 1,
            consecutiveFailures = current.consecutiveFailures + 1,
            lastFailureAtMs = atMs,
            permanentlyInvalid = true,
        )
        entries[url] = next
        return next
    }

    override fun snapshot(): Map<String, SourceHealth> = entries.toMap()
}

/** Tunables for [StreamRouter]. Defaults are conservative and bounded. */
data class StreamRouterPolicy(
    val maxAttemptsPerSource: Int = 2,
    val baseBackoffMs: Long = 150L,
    val maxBackoffMs: Long = 1_200L,
    val jitterMs: Long = 100L,
    val routeCacheTtlMs: Long = 5 * 60 * 1000L,
    val maxSourcesPerChannel: Int = 4,
)

/** Outcome of a routing attempt. */
sealed interface RouteResult {
    data class Routed(
        val channelId: String,
        val source: StreamSource,
        val format: StreamFormat,
        val attempts: Int,
        val fromCache: Boolean,
        val resolveMs: Long,
    ) : RouteResult

    data class Failed(
        val channelId: String,
        val reason: String,
        val attempts: Int,
    ) : RouteResult
}

/** Builds the candidate list for a channel: its own URL first, then playlist-supplied alternates. */
fun LiveTvChannel.toStreamSources(alternates: List<StreamSource> = emptyList()): List<StreamSource> {
    val primary = StreamSource(
        url = streamUrl,
        headers = sourceHeaders,
        label = name,
        isPrimary = true,
    )
    return (listOf(primary) + alternates)
        .filter { it.url.isNotBlank() }
        .distinctBy { it.url }
}

fun detectStreamFormat(url: String): StreamFormat {
    val path = url.substringBefore('?').substringBefore('#').lowercase()
    return when {
        path.endsWith(".m3u8") || path.contains(".m3u8") -> StreamFormat.HLS
        path.endsWith(".mpd") -> StreamFormat.DASH
        path.endsWith(".mp4") || path.endsWith(".webm") || path.endsWith(".mkv") || path.endsWith(".ts") ->
            StreamFormat.PROGRESSIVE
        else -> StreamFormat.UNKNOWN
    }
}
