package com.nuvio.app.features.livetv.streaming

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ZapSessionGuardTest {
    private fun routed(channelId: String) = RouteResult.Routed(
        channelId = channelId,
        source = StreamSource("https://x.example/$channelId.m3u8", isPrimary = true),
        format = StreamFormat.HLS,
        attempts = 1,
        fromCache = false,
        resolveMs = 10,
    )

    @Test
    fun rapidConsecutiveSwitchesLeaveOnlyNewestSession() = runTest {
        val guard = ZapSessionGuard(this)
        val gateA = CompletableDeferred<RouteResult>()
        val gateB = CompletableDeferred<RouteResult>()
        val gateC = CompletableDeferred<RouteResult>()

        val jobA = guard.launchSelection("A") { gateA.await() }
        val jobB = guard.launchSelection("B") { gateB.await() }
        val jobC = guard.launchSelection("C") { gateC.await() }

        assertTrue(jobA.isCancelled)
        assertTrue(jobB.isCancelled)
        assertFalse(jobC.isCancelled)

        gateC.complete(routed("C"))
        jobC.join()

        assertEquals("C", guard.currentState.playingChannelId)
        assertNull(guard.currentState.pendingChannelId)
    }

    @Test
    fun outOfOrderCompletionCannotReplaceNewerChannel() = runTest {
        val guard = ZapSessionGuard(this)
        val tokenA = guard.select("A")
        val tokenB = guard.select("B")

        // A resolves late, after B was selected.
        assertFalse(guard.commit(tokenA))
        assertTrue(guard.commit(tokenB))
        assertEquals("B", guard.currentState.playingChannelId)
    }

    @Test
    fun previousChannelKeepsPlayingUntilNewOneIsReady() = runTest {
        val guard = ZapSessionGuard(this)
        val first = guard.select("A")
        assertTrue(guard.commit(first))
        assertEquals("A", guard.currentState.playingChannelId)

        val gate = CompletableDeferred<RouteResult>()
        val job = guard.launchSelection("B") { gate.await() }
        // While B is preparing, A is still the playing channel.
        assertEquals("A", guard.currentState.playingChannelId)
        assertEquals("B", guard.currentState.pendingChannelId)

        gate.complete(routed("B"))
        job.join()
        assertEquals("B", guard.currentState.playingChannelId)
    }

    @Test
    fun failedPreparationKeepsPreviousChannelAndRecordsError() = runTest {
        val guard = ZapSessionGuard(this)
        val first = guard.select("A")
        guard.commit(first)

        val job = guard.launchSelection("B") {
            RouteResult.Failed("B", "all sources permanently invalid", attempts = 2)
        }
        job.join()

        assertEquals("A", guard.currentState.playingChannelId)
        assertNull(guard.currentState.pendingChannelId)
        assertEquals("all sources permanently invalid", guard.currentState.lastError)
    }

    @Test
    fun cancelPendingDropsInFlightSelection() = runTest {
        val guard = ZapSessionGuard(this)
        val gate = CompletableDeferred<RouteResult>()
        val job = guard.launchSelection("A") { gate.await() }
        guard.cancelPending()
        assertTrue(job.isCancelled)
        assertNull(guard.currentState.pendingChannelId)
        assertNull(guard.currentState.playingChannelId)
    }
}
