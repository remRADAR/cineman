package com.nuvio.app.features.livetv.streaming

import com.nuvio.app.features.livetv.LiveTvChannel
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class LiveTvPlaybackCoordinatorTest {
    private fun channel(id: String) = LiveTvChannel(
        id = id,
        name = id,
        streamUrl = "https://x.example/$id.m3u8",
    )

    @Test
    fun staleResolutionCannotReplaceNewerChannel() = runTest {
        val gates = mutableMapOf<String, CompletableDeferred<StreamValidation>>()
        val validator = StreamValidator { source ->
            gates.getOrPut(source.url) { CompletableDeferred() }.await()
        }
        val ready = mutableListOf<String>()
        val coordinator = LiveTvPlaybackCoordinator(
            scope = this,
            router = StreamRouter(validator = validator, sleep = {}),
            telemetry = PlaybackTelemetry(nowMs = { 0L }),
            onReady = { ch, _ -> ready += ch.id },
        )

        coordinator.select(channel("A"))
        advanceUntilIdle()
        coordinator.select(channel("B"))
        advanceUntilIdle()

        gates["https://x.example/A.m3u8"]!!.complete(StreamValidation.Valid(StreamFormat.HLS))
        advanceUntilIdle()
        gates["https://x.example/B.m3u8"]!!.complete(StreamValidation.Valid(StreamFormat.HLS))
        advanceUntilIdle()

        assertEquals(listOf("B"), ready)
    }

    @Test
    fun switchingCancelsPreviousPreparation() = runTest {
        val gates = mutableMapOf<String, CompletableDeferred<StreamValidation>>()
        val validator = StreamValidator { source ->
            gates.getOrPut(source.url) { CompletableDeferred() }.await()
        }
        val ready = mutableListOf<String>()
        val coordinator = LiveTvPlaybackCoordinator(
            scope = this,
            router = StreamRouter(validator = validator, sleep = {}),
            telemetry = PlaybackTelemetry(nowMs = { 0L }),
            onReady = { ch, _ -> ready += ch.id },
        )

        coordinator.select(channel("A"))
        advanceUntilIdle()
        coordinator.select(channel("B"))
        advanceUntilIdle()
        coordinator.select(channel("C"))
        advanceUntilIdle()

        gates["https://x.example/C.m3u8"]!!.complete(StreamValidation.Valid(StreamFormat.HLS))
        advanceUntilIdle()

        assertEquals(listOf("C"), ready)
        assertEquals("C", coordinator.state.playingChannelId)
    }

    @Test
    fun sourceHealthIsRecordedFromRoutingAndPlaybackOutcomes() = runTest {
        val store = InMemorySourceHealthStore()
        val validator = StreamValidator { source ->
            if (source.url.contains("/A.")) StreamValidation.Retryable("timeout")
            else StreamValidation.Valid(StreamFormat.HLS)
        }
        val ready = mutableListOf<String>()
        val coordinator = LiveTvPlaybackCoordinator(
            scope = this,
            router = StreamRouter(
                validator = validator,
                healthStore = store,
                policy = StreamRouterPolicy(maxAttemptsPerSource = 1),
                sleep = {},
            ),
            telemetry = PlaybackTelemetry(nowMs = { 0L }),
            onReady = { ch, _ -> ready += ch.id },
            nowMs = { 1_000L },
        )

        coordinator.select(channel("A"))
        advanceUntilIdle()
        assertTrue(store.get("https://x.example/A.m3u8").failures > 0)
        assertTrue(ready.isEmpty())

        coordinator.select(channel("B"))
        advanceUntilIdle()
        assertEquals(listOf("B"), ready)
        assertTrue(store.get("https://x.example/B.m3u8").successes > 0)

        coordinator.onPlaybackFailure("rebuffer timeout")
        assertTrue(store.get("https://x.example/B.m3u8").failures > 0)
    }

    @Test
    fun failedSelectionReportsFailureAndKeepsPreviousChannel() = runTest {
        val validator = StreamValidator { source ->
            if (source.url.contains("/B.")) StreamValidation.Permanent("404")
            else StreamValidation.Valid(StreamFormat.HLS)
        }
        val ready = mutableListOf<String>()
        val failed = mutableListOf<String>()
        val coordinator = LiveTvPlaybackCoordinator(
            scope = this,
            router = StreamRouter(validator = validator, sleep = {}),
            telemetry = PlaybackTelemetry(nowMs = { 0L }),
            onReady = { ch, _ -> ready += ch.id },
            onFailed = { ch, reason -> failed += "${ch.id}:$reason" },
        )

        coordinator.select(channel("A"))
        advanceUntilIdle()
        coordinator.select(channel("B"))
        advanceUntilIdle()

        assertEquals(listOf("A"), ready)
        assertEquals(listOf("B:404"), failed)
        assertEquals("A", coordinator.state.playingChannelId)
    }
}
