package com.nuvio.app.features.livetv.streaming

import com.nuvio.app.features.livetv.LiveTvChannel
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class PlaybackRecoveryTest {
    private fun channel(id: String, url: String = "https://x.example/$id.m3u8") = LiveTvChannel(
        id = id,
        name = id,
        streamUrl = url,
    )

    @Test
    fun classifiesHttpStatusesAndRegionalRestrictions() {
        assertEquals(PlaybackFailureKind.HTTP_403, PlaybackFailureClassifier.classify("HTTP 403").kind)
        assertEquals(PlaybackFailureKind.HTTP_404, PlaybackFailureClassifier.classify("HTTP 404").kind)
        assertEquals(PlaybackFailureKind.HTTP_429, PlaybackFailureClassifier.classify("HTTP 429").kind)
        assertEquals(PlaybackFailureKind.HTTP_5XX, PlaybackFailureClassifier.classify("HTTP 503").kind)
        assertEquals(
            PlaybackFailureKind.REGIONAL_RESTRICTION,
            PlaybackFailureClassifier.classify("geo-blocked in your region").kind,
        )
        assertEquals(
            PlaybackFailureKind.STARTUP_TIMEOUT,
            PlaybackFailureClassifier.classify("startup timeout").kind,
        )
        assertEquals(PlaybackFailureKind.MANIFEST_ERROR, PlaybackFailureClassifier.classify("manifest load failed").kind)
        assertEquals(PlaybackFailureKind.SEGMENT_ERROR, PlaybackFailureClassifier.classify("segment 404").kind)
        assertEquals(PlaybackFailureKind.DECODER_ERROR, PlaybackFailureClassifier.classify("decoder init failed").kind)
        assertEquals(PlaybackFailureKind.STALL, PlaybackFailureClassifier.classify("rebuffer timeout").kind)
    }

    @Test
    fun regionalRestrictionAnd404ArePermanent() {
        assertTrue(PlaybackFailureClassifier.classify("geo-blocked").permanent)
        assertTrue(PlaybackFailureClassifier.classify("HTTP 404").permanent)
        assertFalse(PlaybackFailureClassifier.classify("HTTP 503").permanent)
    }

    @Test
    fun playbackFailureReplacesSourceWithUntriedAlternative() = runTest {
        val store = InMemorySourceHealthStore()
        val validator = StreamValidator { StreamValidation.Valid(StreamFormat.HLS) }
        val ready = mutableListOf<String>()
        val failed = mutableListOf<String>()
        val coordinator = LiveTvPlaybackCoordinator(
            scope = this,
            router = StreamRouter(validator = validator, healthStore = store, sleep = {}),
            telemetry = PlaybackTelemetry(nowMs = { 0L }),
            onReady = { ch, routed -> ready += routed.source.url },
            onFailed = { ch, reason -> failed += "${ch.id}:$reason" },
            nowMs = { 1_000L },
        )

        coordinator.select(
            channel("A"),
            alternates = listOf(StreamSource(url = "https://x.example/A-alt.m3u8", isPrimary = false)),
        )
        advanceUntilIdle()
        assertEquals(listOf("https://x.example/A.m3u8"), ready)

        coordinator.onPlaybackFailure("HTTP 404")
        advanceUntilIdle()

        assertEquals(listOf("https://x.example/A.m3u8", "https://x.example/A-alt.m3u8"), ready)
        assertTrue(store.get("https://x.example/A.m3u8").failures > 0)
        assertTrue(failed.isEmpty())
    }

    @Test
    fun exhaustedAlternativesSurfaceFinalError() = runTest {
        val validator = StreamValidator { StreamValidation.Valid(StreamFormat.HLS) }
        val failed = mutableListOf<String>()
        val coordinator = LiveTvPlaybackCoordinator(
            scope = this,
            router = StreamRouter(validator = validator, sleep = {}),
            telemetry = PlaybackTelemetry(nowMs = { 0L }),
            onReady = { _, _ -> },
            onFailed = { ch, reason -> failed += "${ch.id}:$reason" },
            nowMs = { 1_000L },
        )

        coordinator.select(channel("A"))
        advanceUntilIdle()
        coordinator.onPlaybackFailure("HTTP 503")
        advanceUntilIdle()

        assertEquals(listOf("A:Source server error"), failed)
    }

    @Test
    fun recoveryIsBoundedAcrossRepeatedFailures() = runTest {
        val validator = StreamValidator { StreamValidation.Valid(StreamFormat.HLS) }
        val ready = mutableListOf<String>()
        val failed = mutableListOf<String>()
        val coordinator = LiveTvPlaybackCoordinator(
            scope = this,
            router = StreamRouter(validator = validator, sleep = {}),
            telemetry = PlaybackTelemetry(nowMs = { 0L }),
            onReady = { _, routed -> ready += routed.source.url },
            onFailed = { ch, reason -> failed += "${ch.id}:$reason" },
            nowMs = { 1_000L },
        )

        coordinator.select(
            channel("A"),
            alternates = listOf(
                StreamSource(url = "https://x.example/A-2.m3u8"),
                StreamSource(url = "https://x.example/A-3.m3u8"),
            ),
        )
        advanceUntilIdle()
        coordinator.onPlaybackFailure("HTTP 503")
        advanceUntilIdle()
        coordinator.onPlaybackFailure("HTTP 503")
        advanceUntilIdle()
        coordinator.onPlaybackFailure("HTTP 503")
        advanceUntilIdle()

        assertEquals(3, ready.size)
        assertEquals(1, failed.size)
    }
}
