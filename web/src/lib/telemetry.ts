/**
 * Port of commonMain streaming/PlaybackTelemetry.kt (aggregation only).
 * No channel or user identifiers are stored — only an opaque session counter.
 */

export interface SessionMetrics {
  coldStart: boolean
  selectionMs: number | null
  timeToFirstFrameMs: number | null
  zapMs: number | null
  resolutionMs: number | null
  playerStartupMs: number | null
  rebufferCount: number
  rebufferMs: number
  playbackMs: number
  failed: boolean
  recoveredMs: number | null
}

export interface Aggregate {
  count: number
  p50: number | null
  p95: number | null
}

export interface TelemetrySnapshot {
  cold: { timeToFirstFrame: Aggregate; zap: Aggregate; rebufferRatio: Aggregate }
  warm: { timeToFirstFrame: Aggregate; zap: Aggregate; rebufferRatio: Aggregate }
  failureRate: number
  sessions: number
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[Math.max(0, idx)]
}

function agg(values: number[]): Aggregate {
  return { count: values.length, p50: percentile(values, 50), p95: percentile(values, 95) }
}

export class PlaybackTelemetry {
  private sessions: SessionMetrics[] = []
  private current: SessionMetrics | null = null
  private bufferingSince: number | null = null
  private lastPositionMs = 0

  constructor(
    private readonly now: () => number = () => Date.now(),
    private readonly maxSessions = 200,
  ) {}

  startSession(coldStart: boolean): void {
    this.current = {
      coldStart,
      selectionMs: null,
      timeToFirstFrameMs: null,
      zapMs: null,
      resolutionMs: null,
      playerStartupMs: null,
      rebufferCount: 0,
      rebufferMs: 0,
      playbackMs: 0,
      failed: false,
      recoveredMs: null,
    }
    this.bufferingSince = null
    this.lastPositionMs = 0
  }

  markSelection(ms: number): void {
    if (this.current) this.current.selectionMs = ms
  }

  markResolution(ms: number): void {
    if (this.current) this.current.resolutionMs = ms
  }

  markFirstFrame(ms: number): void {
    if (this.current) this.current.timeToFirstFrameMs = ms
  }

  markZap(ms: number): void {
    if (this.current) this.current.zapMs = ms
  }

  markPlayerStartup(ms: number): void {
    if (this.current) this.current.playerStartupMs = ms
  }

  bufferingStart(): void {
    if (this.current && this.bufferingSince === null) this.bufferingSince = this.now()
  }

  bufferingEnd(): void {
    if (this.current && this.bufferingSince !== null) {
      this.current.rebufferMs += this.now() - this.bufferingSince
      this.current.rebufferCount += 1
      this.bufferingSince = null
    }
  }

  /** Absolute position samples; only forward deltas count as playback. */
  progress(positionMs: number): void {
    if (!this.current) return
    const delta = positionMs - this.lastPositionMs
    if (delta > 0 && delta < 5000) this.current.playbackMs += delta
    this.lastPositionMs = positionMs
  }

  markRecovered(ms: number): void {
    if (this.current) this.current.recoveredMs = ms
  }

  fail(): void {
    if (this.current) this.current.failed = true
  }

  endSession(): void {
    if (!this.current) return
    this.bufferingEnd()
    this.sessions.push(this.current)
    if (this.sessions.length > this.maxSessions) this.sessions.shift()
    this.current = null
  }

  snapshot(): TelemetrySnapshot {
    const all = this.sessions
    const pick = (cold: boolean) => all.filter((s) => s.coldStart === cold)
    const ratio = (s: SessionMetrics) => (s.playbackMs > 0 ? s.rebufferMs / s.playbackMs : 0)
    const group = (list: SessionMetrics[]) => ({
      timeToFirstFrame: agg(list.map((s) => s.timeToFirstFrameMs).filter((v): v is number => v !== null)),
      zap: agg(list.map((s) => s.zapMs).filter((v): v is number => v !== null)),
      rebufferRatio: agg(list.filter((s) => s.playbackMs > 0).map(ratio)),
    })
    return {
      cold: group(pick(true)),
      warm: group(pick(false)),
      failureRate: all.length ? all.filter((s) => s.failed).length / all.length : 0,
      sessions: all.length,
    }
  }
}
