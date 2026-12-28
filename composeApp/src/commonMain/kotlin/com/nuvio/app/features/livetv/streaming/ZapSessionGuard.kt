package com.nuvio.app.features.livetv.streaming

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** A single channel-selection attempt. Only the newest token may commit playback. */
data class ZapToken(val generation: Long, val channelId: String)

/** What the player should be showing right now. */
data class ZapState(
    val playingChannelId: String? = null,
    val pendingChannelId: String? = null,
    val lastError: String? = null,
)

/**
 * Guards channel switching against stale sessions.
 *
 * Rules:
 *  - every selection bumps a generation; only the latest generation may commit
 *  - selecting a new channel cancels the in-flight preparation of the previous one
 *  - the previously playing channel stays playing until the new one is ready
 *  - an older resolution completing late is dropped, never allowed to replace a newer channel
 *  - rapid consecutive switches leave exactly one live session
 */
class ZapSessionGuard(
    private val scope: CoroutineScope,
    private val onStateChanged: (ZapState) -> Unit = {},
) {
    private var generation: Long = 0L
    private var state = ZapState()
    private var inFlight: Job? = null

    val currentState: ZapState get() = state

    /** Starts a new selection. Returns the token the caller must present to commit. */
    fun select(channelId: String): ZapToken {
        generation += 1
        inFlight?.cancel()
        inFlight = null
        state = state.copy(pendingChannelId = channelId, lastError = null)
        onStateChanged(state)
        return ZapToken(generation, channelId)
    }

    fun isCurrent(token: ZapToken): Boolean =
        token.generation == generation && token.channelId == state.pendingChannelId

    /** Commits playback for [token] only if it is still the newest selection. */
    fun commit(token: ZapToken): Boolean {
        if (!isCurrent(token)) return false
        state = state.copy(playingChannelId = token.channelId, pendingChannelId = null, lastError = null)
        onStateChanged(state)
        return true
    }

    /** Records a failure for [token] only if it is still the newest selection. */
    fun fail(token: ZapToken, reason: String): Boolean {
        if (!isCurrent(token)) return false
        state = state.copy(pendingChannelId = null, lastError = reason)
        onStateChanged(state)
        return true
    }

    /**
     * Runs [prepare] for [channelId] and commits its result only if the selection is
     * still current when it finishes. Returns true when playback was committed.
     */
    fun launchSelection(
        channelId: String,
        prepare: suspend () -> RouteResult,
    ): Job {
        val token = select(channelId)
        val job = scope.launch {
            val result = try {
                prepare()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                RouteResult.Failed(channelId, error.message ?: "preparation failed", attempts = 0)
            }
            when (result) {
                is RouteResult.Routed -> commit(token)
                is RouteResult.Failed -> fail(token, result.reason)
            }
        }
        inFlight = job
        return job
    }

    /** Cancels any in-flight preparation (e.g. on screen exit). */
    fun cancelPending() {
        generation += 1
        inFlight?.cancel()
        inFlight = null
        if (state.pendingChannelId != null) {
            state = state.copy(pendingChannelId = null)
            onStateChanged(state)
        }
    }
}
