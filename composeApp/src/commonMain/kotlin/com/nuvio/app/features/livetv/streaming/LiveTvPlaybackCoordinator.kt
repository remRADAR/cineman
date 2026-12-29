package com.nuvio.app.features.livetv.streaming

import com.nuvio.app.features.livetv.LiveTvChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/**
 * Single entry point for Live TV channel selection.
 *
 * It owns the [ZapSessionGuard], the [StreamRouter] and the [PlaybackTelemetry], so the
 * screen and the player only report events. Rules:
 *  - selecting a channel cancels the previous preparation
 *  - only the newest selection may call [onReady]; a late result is dropped
 *  - the previous channel keeps playing until the new one is ready (the caller only
 *    navigates from [onReady])
 *  - real playback outcomes are written back to the router's source health
 */
class LiveTvPlaybackCoordinator(
    private val scope: CoroutineScope,
    private val router: StreamRouter,
    private val telemetry: PlaybackTelemetry,
    private val onReady: (LiveTvChannel, RouteResult.Routed) -> Unit,
    private val onFailed: (LiveTvChannel, String) -> Unit = { _, _ -> },
    private val nowMs: () -> Long = ::monotonicMs,
) {
    private val guard = ZapSessionGuard(scope)
    private var inFlight: Job? = null
    private var currentChannel: LiveTvChannel? = null
    private var currentSessionId: Long? = null
    private var currentSourceUrl: String? = null
    private var pendingSessionId: Long? = null
    private var currentSources: List<StreamSource> = emptyList()
    private val triedSources = mutableSetOf<String>()
    private var recoveryAttempts = 0
    private val maxRecoveryAttempts = 3

    val state: ZapState get() = guard.currentState

    private fun finishPendingSession(failureReason: String? = null) {
        val sessionId = pendingSessionId ?: return
        if (failureReason != null) telemetry.onFailure(sessionId, failureReason)
        telemetry.endSession(sessionId)
        pendingSessionId = null
    }

    private fun finishCurrentSession() {
        val sessionId = currentSessionId ?: return
        telemetry.endSession(sessionId)
        currentSessionId = null
    }

    private fun finishStalePendingSession(sessionId: Long) {
        if (pendingSessionId == sessionId) finishPendingSession("superseded")
    }

    fun select(channel: LiveTvChannel, alternates: List<StreamSource> = emptyList()) {
        finishPendingSession("superseded")
        val startType = if (currentChannel == null) PlaybackStartType.COLD else PlaybackStartType.WARM
        val sessionId = telemetry.startSession(startType)
        telemetry.onSelection(sessionId)
        pendingSessionId = sessionId
        inFlight?.cancel()
        val token = guard.select(channel.id)
        inFlight = scope.launch {
            val result = router.route(channel.id, channel.toStreamSources(alternates))
            when (result) {
                is RouteResult.Routed -> {
                    if (!guard.commit(token)) {
                        finishStalePendingSession(sessionId)
                        return@launch
                    }
                    currentSources = channel.toStreamSources(alternates)
                    triedSources.clear()
                    recoveryAttempts = 0
                    telemetry.onRouteResolved(sessionId, result.resolveMs)
                    val previousSessionId = currentSessionId
                    if (previousSessionId != null && previousSessionId != sessionId) {
                        telemetry.endSession(previousSessionId)
                    }
                    currentChannel = channel
                    currentSessionId = sessionId
                    currentSourceUrl = result.source.url
                    pendingSessionId = null
                    onReady(channel, result)
                }

                is RouteResult.Failed -> {
                    if (guard.fail(token, result.reason)) {
                        telemetry.onFailure(sessionId, result.reason)
                        telemetry.endSession(sessionId)
                        if (pendingSessionId == sessionId) pendingSessionId = null
                        onFailed(channel, result.reason)
                    } else {
                        finishStalePendingSession(sessionId)
                    }
                }
            }
        }
    }

    fun onPlayerReady() {
        currentSessionId?.let { telemetry.onPlayerReady(it) }
    }

    fun onFirstFrame() {
        currentSessionId?.let { telemetry.onFirstFrame(it) }
    }

    fun onBufferingStart() {
        currentSessionId?.let { telemetry.onBufferingStart(it) }
    }

    fun onBufferingEnd() {
        currentSessionId?.let { telemetry.onBufferingEnd(it) }
    }

    fun onPlaybackProgress(deltaMs: Long) {
        currentSessionId?.let { telemetry.onPlaybackProgress(it, deltaMs) }
    }

    /**
     * A real playback failure: classify it, mark the source unhealthy, and route
     * the next untried candidate. Bounded by [maxRecoveryAttempts]; when the
     * candidates are exhausted the caller receives [onFailed] with a final reason.
     */
    fun onPlaybackFailure(reason: String) {
        val sessionId = currentSessionId ?: return
        val failure = PlaybackFailureClassifier.classify(reason)
        telemetry.onFailure(sessionId, reason)
        val failedUrl = currentSourceUrl
        if (failedUrl != null) {
            router.recordPlaybackOutcome(failedUrl, success = false, atMs = nowMs(), permanent = failure.permanent)
            triedSources += failedUrl
        }
        if (pendingSessionId != null) {
            finishCurrentSession()
            return
        }
        val channel = currentChannel ?: run {
            finishCurrentSession()
            return
        }
        if (recoveryAttempts >= maxRecoveryAttempts) {
            finishCurrentSession()
            onFailed(channel, failure.reason)
            return
        }
        val remaining = currentSources.filter { it.url !in triedSources }
        if (remaining.isEmpty()) {
            finishCurrentSession()
            onFailed(channel, failure.reason)
            return
        }
        recoveryAttempts += 1
        inFlight?.cancel()
        val token = guard.select(channel.id)
        inFlight = scope.launch {
            val result = router.route(channel.id, remaining)
            when (result) {
                is RouteResult.Routed -> {
                    if (!guard.commit(token)) return@launch
                    triedSources += result.source.url
                    currentSourceUrl = result.source.url
                    telemetry.onRouteResolved(sessionId, result.resolveMs)
                    onReady(channel, result)
                }
                is RouteResult.Failed -> {
                    if (guard.fail(token, result.reason)) {
                        finishCurrentSession()
                        onFailed(channel, result.reason)
                    }
                }
            }
        }
    }

    fun onPlaybackSuccess() {
        currentSourceUrl?.let { router.recordPlaybackOutcome(it, success = true, atMs = nowMs()) }
    }

    fun onRecovery(recoveryMs: Long) {
        currentSessionId?.let { telemetry.onRecovery(it, recoveryMs) }
    }

    fun endCurrentSession() {
        finishCurrentSession()
    }

    fun cancel() {
        inFlight?.cancel()
        inFlight = null
        guard.cancelPending()
        val hadPendingSession = pendingSessionId != null
        finishPendingSession()
        if (!hadPendingSession) finishCurrentSession()
    }
}
