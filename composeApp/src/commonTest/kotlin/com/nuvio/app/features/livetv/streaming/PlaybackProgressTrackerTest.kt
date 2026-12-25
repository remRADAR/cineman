package com.nuvio.app.features.livetv.streaming

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PlaybackProgressTrackerTest {
    @Test
    fun firstSampleIsNotCounted() {
        val tracker = PlaybackProgressTracker()
        assertNull(tracker.onPosition(1_000, isPlaying = true, isLoading = false))
    }

    @Test
    fun accumulatesRealPlaybackAdvance() {
        val tracker = PlaybackProgressTracker()
        tracker.onPosition(1_000, isPlaying = true, isLoading = false)
        assertEquals(1_000L, tracker.onPosition(2_000, isPlaying = true, isLoading = false))
        assertEquals(1_000L, tracker.onPosition(3_000, isPlaying = true, isLoading = false))
    }

    @Test
    fun pausedOrBufferingSamplesContributeNothing() {
        val tracker = PlaybackProgressTracker()
        tracker.onPosition(1_000, isPlaying = true, isLoading = false)
        assertNull(tracker.onPosition(1_000, isPlaying = false, isLoading = false))
        assertNull(tracker.onPosition(1_000, isPlaying = true, isLoading = true))
        // Resuming from the same position still counts the next real advance.
        assertEquals(1_000L, tracker.onPosition(2_000, isPlaying = true, isLoading = false))
    }

    @Test
    fun seekIsNotCountedAsPlayback() {
        val tracker = PlaybackProgressTracker(maxDeltaMs = 5_000)
        tracker.onPosition(1_000, isPlaying = true, isLoading = false)
        assertNull(tracker.onPosition(60_000, isPlaying = true, isLoading = false))
        assertEquals(1_000L, tracker.onPosition(61_000, isPlaying = true, isLoading = false))
    }

    @Test
    fun resetDropsThePreviousSample() {
        val tracker = PlaybackProgressTracker()
        tracker.onPosition(1_000, isPlaying = true, isLoading = false)
        tracker.reset()
        assertNull(tracker.onPosition(2_000, isPlaying = true, isLoading = false))
    }

    @Test
    fun progressFeedsRebufferRatio() {
        var clock = 0L
        val telemetry = PlaybackTelemetry(nowMs = { clock })
        val tracker = PlaybackProgressTracker()
        val id = telemetry.startSession(PlaybackStartType.WARM)
        clock = 100
        telemetry.onSelection(id)
        clock = 200
        telemetry.onFirstFrame(id)

        // 10 s of real playback reported through the tracker.
        tracker.onPosition(0, isPlaying = true, isLoading = false)
        repeat(10) { second ->
            val delta = tracker.onPosition((second + 1) * 1_000L, isPlaying = true, isLoading = false)
            if (delta != null) telemetry.onPlaybackProgress(id, delta)
        }
        // 500 ms of buffering.
        clock = 1_000
        telemetry.onBufferingStart(id)
        clock = 1_500
        telemetry.onBufferingEnd(id)
        telemetry.endSession(id)

        val warm = telemetry.snapshot().warm
        assertEquals(0.05, warm.rebufferRatio, 1e-9)
    }
}
