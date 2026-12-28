package com.nuvio.app.features.livetv.streaming

import kotlin.time.TimeSource

/**
 * Monotonic millisecond clock for elapsed-duration measurements (route cache TTL,
 * source-health timestamps, selection/first-frame timing, buffering and playback
 * durations). Never wall-clock time: a system clock change must not corrupt them.
 *
 * Production code uses [monotonicMs]; tests inject a deterministic counter.
 */
private val monotonicOrigin = TimeSource.Monotonic.markNow()

fun monotonicMs(): Long = monotonicOrigin.elapsedNow().inWholeMilliseconds
