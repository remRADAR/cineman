package com.nuvio.app.features.livetv.streaming

/**
 * Turns player position samples into playback-time deltas for [PlaybackTelemetry].
 *
 * The player position ticker reports an absolute position; telemetry needs the time that
 * actually played. This tracker keeps the last sample and returns the positive advance,
 * so a paused or buffering player contributes nothing and a seek (a jump larger than
 * [maxDeltaMs]) is not counted as playback. It is a no-op until two samples exist.
 */
class PlaybackProgressTracker(
    private val maxDeltaMs: Long = 5_000L,
) {
    private var lastPositionMs: Long? = null

    /**
     * Feeds one position sample. Returns the playback delta to report, or null when the
     * sample must not count (not playing, buffering, first sample, seek, or no advance).
     */
    fun onPosition(positionMs: Long, isPlaying: Boolean, isLoading: Boolean): Long? {
        val previous = lastPositionMs
        lastPositionMs = positionMs
        if (!isPlaying || isLoading) return null
        if (previous == null) return null
        val delta = positionMs - previous
        if (delta <= 0L || delta > maxDeltaMs) return null
        return delta
    }

    fun reset() {
        lastPositionMs = null
    }
}
