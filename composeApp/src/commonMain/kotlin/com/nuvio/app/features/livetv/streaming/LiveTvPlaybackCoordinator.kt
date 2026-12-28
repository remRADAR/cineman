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

    val state: ZapState get() = guard.currentState

    fun select(channel: LiveTvChannel, alternates: List<StreamSource> = emptyList()) {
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
                        telemetry.onFailure(sessionId, "superseded")
                        telemetry.endSession(sessionId)
                        return@launch
                    }
                    telemetry.onRouteResolved(sessionId, result.resolveMs)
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
                        pendingSessionId = null
                        onFailed(channel, result.reason)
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

    fun onPlaybackFailure(reason: String) {
        val sessionId = currentSessionId ?: return
        telemetry.onFailure(sessionId, reason)
        currentSourceUrl?.let { router.recordPlaybackOutcome(it, success = false, atMs = nowMs()) }
    }

    fun onPlaybackSuccess() {
        currentSourceUrl?.let { router.recordPlaybackOutcome(it, success = true, atMs = nowMs()) }
    }

    fun onRecovery(recoveryMs: Long) {
        currentSessionId?.let { telemetry.onRecovery(it, recoveryMs) }
    }

    fun endCurrentSession() {
        currentSessionId?.let { telemetry.endSession(it) }
        currentSessionId = null
    }

    fun cancel() {
        inFlight?.cancel()
        inFlight = null
        guard.cancelPending()
        pendingSessionId?.let { telemetry.endSession(it) }
        pendingSessionId = null
    }
}
