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

    private fun assertFailure(
        input: String,
        kind: PlaybackFailureKind,
        retryable: Boolean,
        permanent: Boolean,
        reason: String,
    ) {
        val failure = PlaybackFailureClassifier.classify(input)
        assertEquals(kind, failure.kind, input)
        assertEquals(retryable, failure.retryable, input)
        assertEquals(permanent, failure.permanent, input)
        assertEquals(reason, failure.reason, input)
    }

    @Test
    fun classifiesStartupTimeouts() {
        assertFailure("startup timeout", PlaybackFailureKind.STARTUP_TIMEOUT, true, false, "Stream did not start in time")
        assertFailure("stream timed out before first frame", PlaybackFailureKind.STARTUP_TIMEOUT, true, false, "Stream did not start in time")
    }

    @Test
    fun classifiesRebufferAndStallFailuresBeforeGenericTimeouts() {
        assertFailure("rebuffer timeout", PlaybackFailureKind.STALL, true, false, "Playback stalled")
        assertFailure("buffering stalled", PlaybackFailureKind.STALL, true, false, "Playback stalled")
        assertFailure("playback stall detected", PlaybackFailureKind.STALL, true, false, "Playback stalled")
    }

    @Test
    fun classifiesManifestFailuresBeforeGenericTimeouts() {
        assertFailure("manifest load failed", PlaybackFailureKind.MANIFEST_ERROR, true, false, "Stream manifest could not be loaded")
        assertFailure("manifest load timeout", PlaybackFailureKind.MANIFEST_ERROR, true, false, "Stream manifest could not be loaded")
    }

    @Test
    fun classifiesSegmentFailuresBeforeHttpAndGenericTimeouts() {
        assertFailure("segment 404", PlaybackFailureKind.SEGMENT_ERROR, true, false, "Media segment could not be loaded")
        assertFailure("segment request timeout", PlaybackFailureKind.SEGMENT_ERROR, true, false, "Media segment could not be loaded")
        assertFailure("fragLoadError", PlaybackFailureKind.SEGMENT_ERROR, true, false, "Media segment could not be loaded")
    }

    @Test
    fun classifiesHttpStatusesWithRetryabilityAndPermanence() {
        assertFailure("HTTP 403", PlaybackFailureKind.HTTP_403, false, true, "Source refused access (HTTP 403)")
        assertFailure("HTTP 404", PlaybackFailureKind.HTTP_404, false, true, "Source not found (HTTP 404)")
        assertFailure("HTTP 429", PlaybackFailureKind.HTTP_429, true, false, "Source is rate limiting (HTTP 429)")
        assertFailure("HTTP 503", PlaybackFailureKind.HTTP_5XX, true, false, "Source server error")
    }

    @Test
    fun classifiesRegionalDecoderAudioAndNetworkFailures() {
        assertFailure("geo-blocked in your region", PlaybackFailureKind.REGIONAL_RESTRICTION, false, true, "Restricted in this region")
        assertFailure("decoder init failed", PlaybackFailureKind.DECODER_ERROR, true, false, "This device could not decode the stream")
        assertFailure("audio init failed", PlaybackFailureKind.AUDIO_ERROR, true, false, "Audio could not be initialised")
        assertFailure("network interruption", PlaybackFailureKind.NETWORK, true, false, "Network interruption")
    }

    @Test
    fun distinguishesExpiredUrlsFromAuthenticationAndAccessFailures() {
        assertFailure("HTTP 403 expired URL", PlaybackFailureKind.EXPIRED_URL, true, false, "Stream URL expired")
        assertFailure("expired source URL", PlaybackFailureKind.EXPIRED_URL, true, false, "Stream URL expired")
        assertFailure("HTTP 403", PlaybackFailureKind.HTTP_403, false, true, "Source refused access (HTTP 403)")
        assertFailure("token expired", PlaybackFailureKind.AUTH, false, true, "Source requires authentication")
    }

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
    fun permanentPlaybackFailureExcludesSourceButAllowsUntriedAlternate() = runTest {
        val store = InMemorySourceHealthStore()
        var validations = 0
        val validator = StreamValidator {
            validations += 1
            StreamValidation.Valid(StreamFormat.HLS)
        }
        val ready = mutableListOf<String>()
        val coordinator = LiveTvPlaybackCoordinator(
            scope = this,
            router = StreamRouter(validator = validator, healthStore = store, sleep = {}),
            telemetry = PlaybackTelemetry(nowMs = { 0L }),
            onReady = { _, routed -> ready += routed.source.url },
            nowMs = { 1_000L },
        )
        val alternates = listOf(StreamSource(url = "https://x.example/A-alt.m3u8", isPrimary = false))

        coordinator.select(channel("A"), alternates = alternates)
        advanceUntilIdle()
        coordinator.onPlaybackFailure("geo-blocked in your region")
        advanceUntilIdle()

        assertEquals(listOf("https://x.example/A.m3u8", "https://x.example/A-alt.m3u8"), ready)
        assertTrue(store.get("https://x.example/A.m3u8").permanentlyInvalid)
        assertEquals(2, validations)

        coordinator.select(channel("A"), alternates = alternates)
        advanceUntilIdle()
        assertEquals(2, validations, "a permanently invalid source must not be probed again")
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
