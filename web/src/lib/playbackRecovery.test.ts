import { describe, expect, it, vi } from 'vitest'
import { classifyPlaybackError, PlaybackRecoveryController } from './playbackRecovery'
import { StreamRouter, type StreamValidator } from './streamRouter'
import type { StreamSource } from './types'

const src = (url: string, isPrimary = false): StreamSource => ({
  url,
  headers: {},
  label: url,
  isPrimary,
})

describe('classifyPlaybackError', () => {
  it('classifies HTTP statuses and regional restrictions', () => {
    expect(classifyPlaybackError({ httpStatus: 403 }).kind).toBe('http_403')
    expect(classifyPlaybackError({ httpStatus: 404 }).kind).toBe('http_404')
    expect(classifyPlaybackError({ httpStatus: 429 }).kind).toBe('http_429')
    expect(classifyPlaybackError({ httpStatus: 503 }).kind).toBe('http_5xx')
    expect(classifyPlaybackError({ message: 'geo-blocked in your region' }).kind).toBe('regional_restriction')
    expect(classifyPlaybackError({ message: 'Stream did not start in time', timedOut: true }).kind).toBe('startup_timeout')
    expect(classifyPlaybackError({ mediaErrorCode: 3 }).kind).toBe('decoder_error')
    expect(classifyPlaybackError({ hlsDetails: 'manifestLoadError' }).kind).toBe('manifest_error')
    expect(classifyPlaybackError({ hlsDetails: 'fragLoadError' }).kind).toBe('segment_error')
  })

  it('marks regional restrictions and 404s as permanent', () => {
    expect(classifyPlaybackError({ message: 'geo-blocked' }).permanent).toBe(true)
    expect(classifyPlaybackError({ httpStatus: 404 }).permanent).toBe(true)
    expect(classifyPlaybackError({ httpStatus: 503 }).permanent).toBe(false)
  })
})

describe('PlaybackRecoveryController', () => {
  const okValidator: StreamValidator = async () => ({ kind: 'valid', format: 'hls' })

  it('replaces a failed source with the next untried candidate', async () => {
    const router = new StreamRouter(okValidator)
    const recovery = new PlaybackRecoveryController(router)
    const sources = [src('https://a.test/live.m3u8', true), src('https://b.test/live.m3u8')]
    const outcome = await recovery.recover(
      'chan',
      sources,
      'https://a.test/live.m3u8',
      { httpStatus: 404 },
      new AbortController().signal,
    )
    expect(outcome.route?.source.url).toBe('https://b.test/live.m3u8')
    expect(outcome.exhausted).toBe(false)
    expect(router.healthOf('https://a.test/live.m3u8').consecutiveFailures).toBe(1)
  })

  it('reports exhaustion when no untried source remains', async () => {
    const router = new StreamRouter(okValidator)
    const recovery = new PlaybackRecoveryController(router)
    const outcome = await recovery.recover(
      'chan',
      [src('https://a.test/live.m3u8', true)],
      'https://a.test/live.m3u8',
      { httpStatus: 500 },
      new AbortController().signal,
    )
    expect(outcome.route).toBeNull()
    expect(outcome.exhausted).toBe(true)
    expect(outcome.lastFailure?.kind).toBe('http_5xx')
  })

  it('bounds recovery attempts', async () => {
    const router = new StreamRouter(okValidator)
    const recovery = new PlaybackRecoveryController(router, { maxRecoveryAttempts: 1 })
    const sources = [src('https://a.test/1.m3u8'), src('https://b.test/2.m3u8'), src('https://c.test/3.m3u8')]
    const first = await recovery.recover('chan', sources, 'https://a.test/1.m3u8', {}, new AbortController().signal)
    expect(first.route?.source.url).toBe('https://b.test/2.m3u8')
    const second = await recovery.recover('chan', sources, 'https://b.test/2.m3u8', {}, new AbortController().signal)
    expect(second.route).toBeNull()
    expect(second.exhausted).toBe(true)
  })

  it('does not retry a source that already failed', async () => {
    const validator = vi.fn<StreamValidator>(async () => ({ kind: 'valid', format: 'hls' }))
    const router = new StreamRouter(validator)
    const recovery = new PlaybackRecoveryController(router)
    const sources = [src('https://a.test/1.m3u8'), src('https://b.test/2.m3u8')]
    await recovery.recover('chan', sources, 'https://a.test/1.m3u8', {}, new AbortController().signal)
    const second = await recovery.recover('chan', sources, 'https://b.test/2.m3u8', {}, new AbortController().signal)
    expect(second.route).toBeNull()
    expect(validator).toHaveBeenCalledTimes(1)
  })
})
