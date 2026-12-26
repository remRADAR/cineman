package com.nuvio.app.features.livetv.streaming

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class PlaybackTelemetryTest {
    private var clock = 0L
    private fun telemetry() = PlaybackTelemetry(nowMs = { clock })

    @Test
    fun rebufferRatioIsBufferingOverPlayback() {
        val telemetry = telemetry()
        val id = telemetry.startSession(PlaybackStartType.COLD)
        clock = 100
        telemetry.onSelection(id)
        clock = 200
        telemetry.onFirstFrame(id)
        telemetry.onPlaybackProgress(id, 10_000)
        clock = 300
        telemetry.onBufferingStart(id)
        clock = 800
        telemetry.onBufferingEnd(id)
        telemetry.endSession(id)

        val cold = telemetry.snapshot().cold
        assertEquals(1, cold.sessions)
        assertEquals(0.05, cold.rebufferRatio, 1e-9)
        assertEquals(1.0, cold.rebufferFrequency, 1e-9)
    }

    @Test
    fun p95IsComputedPerStartType() {
        val telemetry = telemetry()
        for (i in 1..20) {
            clock = 0
            val id = telemetry.startSession(PlaybackStartType.COLD)
            clock = i * 100L
            telemetry.onFirstFrame(id)
            telemetry.endSession(id)
        }
        val cold = telemetry.snapshot().cold
        assertEquals(20, cold.timeToFirstFrameMs.count)
        assertEquals(1_000L, cold.timeToFirstFrameMs.p50)
        assertEquals(1_900L, cold.timeToFirstFrameMs.p95)
    }

    @Test
    fun coldAndWarmStartsAreSeparated() {
        val telemetry = telemetry()
        clock = 0
        val cold = telemetry.startSession(PlaybackStartType.COLD)
        clock = 500
        telemetry.onFirstFrame(cold)
        telemetry.endSession(cold)

        clock = 0
        val warm = telemetry.startSession(PlaybackStartType.WARM)
        clock = 100
        telemetry.onSelection(warm)
        clock = 300
        telemetry.onFirstFrame(warm)
        telemetry.endSession(warm)

        val snapshot = telemetry.snapshot()
        assertEquals(1, snapshot.cold.sessions)
        assertEquals(1, snapshot.warm.sessions)
        assertEquals(500L, snapshot.cold.timeToFirstFrameMs.p50)
        assertEquals(300L, snapshot.warm.timeToFirstFrameMs.p50)
        assertEquals(200L, snapshot.warm.zapLatencyMs.p50)
        assertEquals(0, snapshot.cold.zapLatencyMs.count)
    }

    @Test
    fun failureRateCountsFailedSessions() {
        val telemetry = telemetry()
        repeat(4) { index ->
            clock = 0
            val id = telemetry.startSession(PlaybackStartType.COLD)
            clock = 100
            telemetry.onFirstFrame(id)
            if (index == 0) telemetry.onFailure(id, "source failed")
            telemetry.endSession(id)
        }
        val cold = telemetry.snapshot().cold
        assertEquals(0.25, cold.failureRate, 1e-9)
        assertEquals(0.75, cold.stabilityRate, 1e-9)
    }

    @Test
    fun recoveryTimeIsRecorded() {
        val telemetry = telemetry()
        val id = telemetry.startSession(PlaybackStartType.WARM)
        clock = 100
        telemetry.onFirstFrame(id)
        telemetry.onRecovery(id, 750)
        telemetry.endSession(id)

        val warm = telemetry.snapshot().warm
        assertEquals(1, warm.recoveryMs.count)
        assertEquals(750L, warm.recoveryMs.p50)
        assertEquals(750L, warm.recoveryMs.p95)
    }

    @Test
    fun ringBufferIsBounded() {
        val telemetry = PlaybackTelemetry(nowMs = { clock }, capacity = 3)
        repeat(5) {
            val id = telemetry.startSession(PlaybackStartType.COLD)
            telemetry.endSession(id)
        }
        assertEquals(3, telemetry.snapshot().totalSessions)
        assertTrue(telemetry.snapshot().cold.sessions == 3)
    }
}
