package com.nuvio.app.features.livetv.streaming

/** Cold = first channel of a session; warm = a switch while another channel is playing. */
enum class PlaybackStartType { COLD, WARM }

/** One finished playback session. No channel or user identifier is kept. */
data class PlaybackSessionRecord(
    val sessionId: Long,
    val startType: PlaybackStartType,
    val selectionLatencyMs: Long? = null,
    val timeToFirstFrameMs: Long? = null,
    val zapLatencyMs: Long? = null,
    val streamResolutionMs: Long? = null,
    val playerStartupMs: Long? = null,
    val rebufferCount: Int = 0,
    val rebufferMs: Long = 0L,
    val playbackMs: Long = 0L,
    val failed: Boolean = false,
    val recoveryMs: Long? = null,
    val stable: Boolean = false,
) {
    /** Buffering time relative to playback time. */
    val rebufferRatio: Double
        get() = if (playbackMs <= 0L) 0.0 else rebufferMs.toDouble() / playbackMs.toDouble()
}

data class MetricSummary(val count: Int, val p50: Long, val p95: Long)

data class PlaybackStartTypeSummary(
    val sessions: Int,
    val timeToFirstFrameMs: MetricSummary,
    val zapLatencyMs: MetricSummary,
    val selectionLatencyMs: MetricSummary,
    val streamResolutionMs: MetricSummary,
    val playerStartupMs: MetricSummary,
    val recoveryMs: MetricSummary,
    val rebufferRatio: Double,
    val rebufferFrequency: Double,
    val failureRate: Double,
    val stabilityRate: Double,
)

data class PlaybackTelemetrySnapshot(
    val totalSessions: Int,
    val cold: PlaybackStartTypeSummary,
    val warm: PlaybackStartTypeSummary,
)

/**
 * In-memory playback telemetry for Live TV.
 *
 * Sessions are identified by an opaque counter only; nothing about the user or the
 * channel is stored. Completed sessions are kept in a bounded ring buffer and read
 * out as p50/p95 aggregates, with cold starts reported separately from warm switches.
 */
class PlaybackTelemetry(
    private val nowMs: () -> Long = ::monotonicMs,
    private val capacity: Int = 200,
) {
    private class Session(
        val id: Long,
        val startType: PlaybackStartType,
        val startedAtMs: Long,
    ) {
        var selectionAtMs: Long? = null
        var routeResolvedAtMs: Long? = null
        var bufferingStartedAtMs: Long? = null
        var rebufferCount: Int = 0
        var rebufferMs: Long = 0L
        var playbackMs: Long = 0L
        var failed: Boolean = false
        var recoveryMs: Long? = null
        var streamResolutionMs: Long? = null
        var playerStartupMs: Long? = null
        var selectionLatencyMs: Long? = null
        var timeToFirstFrameMs: Long? = null
        var zapLatencyMs: Long? = null
    }

    private var nextId = 1L
    private val active = mutableMapOf<Long, Session>()
    private val completed = ArrayDeque<PlaybackSessionRecord>()
    private var lastPlayingSessionId: Long? = null

    fun startSession(startType: PlaybackStartType): Long {
        val id = nextId++
        active[id] = Session(id, startType, nowMs())
        return id
    }

    /** User selected the channel. */
    fun onSelection(sessionId: Long) {
        val session = active[sessionId] ?: return
        val at = nowMs()
        session.selectionAtMs = at
        session.selectionLatencyMs = (at - session.startedAtMs).coerceAtLeast(0L)
    }

    /** The router resolved a playable source. */
    fun onRouteResolved(sessionId: Long, resolveMs: Long) {
        val session = active[sessionId] ?: return
        session.routeResolvedAtMs = nowMs()
        session.streamResolutionMs = resolveMs.coerceAtLeast(0L)
    }

    /** The player reported it is ready to render. */
    fun onPlayerReady(sessionId: Long) {
        val session = active[sessionId] ?: return
        val at = nowMs()
        val base = session.routeResolvedAtMs ?: session.startedAtMs
        session.playerStartupMs = (at - base).coerceAtLeast(0L)
    }

    /** The first video frame was rendered. */
    fun onFirstFrame(sessionId: Long) {
        val session = active[sessionId] ?: return
        val at = nowMs()
        session.timeToFirstFrameMs = (at - session.startedAtMs).coerceAtLeast(0L)
        val selectionAt = session.selectionAtMs
        if (selectionAt != null && lastPlayingSessionId != null && lastPlayingSessionId != sessionId) {
            session.zapLatencyMs = (at - selectionAt).coerceAtLeast(0L)
        }
        lastPlayingSessionId = sessionId
    }

    fun onBufferingStart(sessionId: Long) {
        val session = active[sessionId] ?: return
        if (session.bufferingStartedAtMs == null) {
            session.bufferingStartedAtMs = nowMs()
            session.rebufferCount += 1
        }
    }

    fun onBufferingEnd(sessionId: Long) {
        val session = active[sessionId] ?: return
        val started = session.bufferingStartedAtMs ?: return
        session.rebufferMs += (nowMs() - started).coerceAtLeast(0L)
        session.bufferingStartedAtMs = null
    }

    fun onPlaybackProgress(sessionId: Long, deltaMs: Long) {
        val session = active[sessionId] ?: return
        session.playbackMs += deltaMs.coerceAtLeast(0L)
    }

    fun onFailure(sessionId: Long, reason: String) {
        val session = active[sessionId] ?: return
        session.failed = true
    }

    fun onRecovery(sessionId: Long, recoveryMs: Long) {
        val session = active[sessionId] ?: return
        session.recoveryMs = recoveryMs.coerceAtLeast(0L)
    }

    fun endSession(sessionId: Long) {
        val session = active.remove(sessionId) ?: return
        val record = PlaybackSessionRecord(
            sessionId = session.id,
            startType = session.startType,
            selectionLatencyMs = session.selectionLatencyMs,
            timeToFirstFrameMs = session.timeToFirstFrameMs,
            zapLatencyMs = session.zapLatencyMs,
            streamResolutionMs = session.streamResolutionMs,
            playerStartupMs = session.playerStartupMs,
            rebufferCount = session.rebufferCount,
            rebufferMs = session.rebufferMs,
            playbackMs = session.playbackMs,
            failed = session.failed,
            recoveryMs = session.recoveryMs,
            stable = !session.failed && session.timeToFirstFrameMs != null,
        )
        completed.addLast(record)
        while (completed.size > capacity) completed.removeFirst()
    }

    fun snapshot(): PlaybackTelemetrySnapshot {
        val records = completed.toList()
        return PlaybackTelemetrySnapshot(
            totalSessions = records.size,
            cold = summarize(records.filter { it.startType == PlaybackStartType.COLD }),
            warm = summarize(records.filter { it.startType == PlaybackStartType.WARM }),
        )
    }

    private fun summarize(records: List<PlaybackSessionRecord>): PlaybackStartTypeSummary {
        val totalPlayback = records.sumOf { it.playbackMs }
        val totalRebuffer = records.sumOf { it.rebufferMs }
        return PlaybackStartTypeSummary(
            sessions = records.size,
            timeToFirstFrameMs = metric(records.mapNotNull { it.timeToFirstFrameMs }),
            zapLatencyMs = metric(records.mapNotNull { it.zapLatencyMs }),
            selectionLatencyMs = metric(records.mapNotNull { it.selectionLatencyMs }),
            streamResolutionMs = metric(records.mapNotNull { it.streamResolutionMs }),
            playerStartupMs = metric(records.mapNotNull { it.playerStartupMs }),
            recoveryMs = metric(records.mapNotNull { it.recoveryMs }),
            rebufferRatio = if (totalPlayback <= 0L) 0.0 else totalRebuffer.toDouble() / totalPlayback.toDouble(),
            rebufferFrequency = if (records.isEmpty()) 0.0 else records.sumOf { it.rebufferCount }.toDouble() / records.size,
            failureRate = if (records.isEmpty()) 0.0 else records.count { it.failed }.toDouble() / records.size,
            stabilityRate = if (records.isEmpty()) 0.0 else records.count { it.stable }.toDouble() / records.size,
        )
    }

    private fun metric(values: List<Long>): MetricSummary {
        if (values.isEmpty()) return MetricSummary(0, 0L, 0L)
        val sorted = values.sorted()
        return MetricSummary(sorted.size, percentile(sorted, 50), percentile(sorted, 95))
    }

    private fun percentile(sorted: List<Long>, p: Int): Long {
        if (sorted.isEmpty()) return 0L
        val rank = kotlin.math.ceil(p / 100.0 * sorted.size).toInt().coerceIn(1, sorted.size)
        return sorted[rank - 1]
    }
}
