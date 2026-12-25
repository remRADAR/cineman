import { describe, expect, it } from 'vitest'
import { StreamRouter, detectStreamFormat } from './streamRouter'
import { PlaybackTelemetry } from './telemetry'
import { ZapSessionGuard } from './zapGuard'
import type { StreamSource, StreamValidation } from './types'

const src = (url: string, primary = true): StreamSource => ({ url, headers: {}, label: url, isPrimary: primary })

describe('ZapSessionGuard', () => {
  it('drops an older selection after a newer one begins', () => {
    const g = new ZapSessionGuard()
    const a = g.begin('a')
    const b = g.begin('b')
    expect(a.signal.aborted).toBe(true)
    expect(g.isCurrent(a)).toBe(false)
    expect(g.commit(a)).toBe(false)
    expect(g.commit(b)).toBe(true)
    expect(g.playingChannelId).toBe('b')
  })
})

describe('StreamRouter', () => {
  it('retries a retryable source up to maxAttempts then falls back', async () => {
    let calls = 0
    const validator = async (s: StreamSource): Promise<StreamValidation> => {
      calls += 1
      return s.url === 'a' ? { kind: 'retryable', reason: '503' } : { kind: 'valid', format: 'hls' }
    }
    const router = new StreamRouter(validator, { maxAttempts: 3, baseBackoffMs: 1, maxBackoffMs: 2, cacheTtlMs: 1000, requestTimeoutMs: 100 })
    const route = await router.route('ch', [src('a'), src('b', false)], new AbortController().signal)
    expect(route?.source.url).toBe('b')
    expect(calls).toBe(4)
  })

  it('never retries a permanently invalid source', async () => {
    let calls = 0
    const router = new StreamRouter(async () => {
      calls += 1
      return { kind: 'permanent', reason: '404' }
    }, { maxAttempts: 3, baseBackoffMs: 1, maxBackoffMs: 2, cacheTtlMs: 1000, requestTimeoutMs: 100 })
    const route = await router.route('ch', [src('a')], new AbortController().signal)
    expect(route).toBeNull()
    expect(calls).toBe(1)
    expect(router.healthOf('a').permanentlyInvalid).toBe(true)
  })

  it('invalidates the cached route after a recorded playback failure', async () => {
    const router = new StreamRouter(async () => ({ kind: 'valid', format: 'hls' }), {
      maxAttempts: 1, baseBackoffMs: 1, maxBackoffMs: 2, cacheTtlMs: 60_000, requestTimeoutMs: 100,
    })
    const first = await router.route('ch', [src('a'), src('b', false)], new AbortController().signal)
    expect(first?.source.url).toBe('a')
    router.recordPlaybackOutcome('a', false)
    const second = await router.route('ch', [src('a'), src('b', false)], new AbortController().signal)
    expect(second?.source.url).toBe('b')
  })

  it('detects formats from content type and body', () => {
    expect(detectStreamFormat('application/vnd.apple.mpegurl', '')).toBe('hls')
    expect(detectStreamFormat('', '#EXTM3U\n')).toBe('hls')
    expect(detectStreamFormat('application/dash+xml', '')).toBe('dash')
    expect(detectStreamFormat('video/mp4', '')).toBe('progressive')
  })
})

describe('PlaybackTelemetry', () => {
  it('computes rebuffer ratio and separates cold from warm', () => {
    let t = 0
    const tel = new PlaybackTelemetry(() => t)
    tel.startSession(true)
    tel.markFirstFrame(900)
    tel.progress(0)
    tel.progress(4000)
    tel.bufferingStart()
    t = 500
    tel.bufferingEnd()
    tel.progress(8000)
    tel.endSession()

    tel.startSession(false)
    tel.markFirstFrame(300)
    tel.progress(0)
    tel.progress(2000)
    tel.endSession()

    const snap = tel.snapshot()
    expect(snap.cold.timeToFirstFrame.p50).toBe(900)
    expect(snap.warm.timeToFirstFrame.p50).toBe(300)
    expect(snap.cold.rebufferRatio.p50).toBeCloseTo(0.0625)
    expect(snap.warm.rebufferRatio.p50).toBe(0)
    expect(snap.failureRate).toBe(0)
  })

  it('reports failure rate and p95', () => {
    const tel = new PlaybackTelemetry(() => 0)
    for (const v of [100, 200, 300, 400, 1000]) {
      tel.startSession(false)
      tel.markFirstFrame(v)
      tel.endSession()
    }
    tel.startSession(false)
    tel.fail()
    tel.endSession()
    const snap = tel.snapshot()
    expect(snap.warm.timeToFirstFrame.p95).toBe(1000)
    expect(snap.failureRate).toBeCloseTo(1 / 6)
  })
})
