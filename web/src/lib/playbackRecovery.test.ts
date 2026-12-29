import { describe, expect, it, vi } from 'vitest'
import {
  classifyPlaybackError,
  PlaybackRecoveryController,
  type PlaybackErrorInput,
  type PlaybackFailure,
} from './playbackRecovery'
import { StreamRouter, type StreamValidator } from './streamRouter'
import type { StreamSource } from './types'

const src = (url: string, isPrimary = false): StreamSource => ({
  url,
  headers: {},
  label: url,
  isPrimary,
})

const expectFailure = (
  input: PlaybackErrorInput,
  kind: PlaybackFailure['kind'],
  retryable: boolean,
  permanent: boolean,
  reason: string,
) => {
  expect(classifyPlaybackError(input)).toEqual({ kind, retryable, permanent, reason })
}

describe('classifyPlaybackError', () => {
  it('classifies startup timeouts separately from stalls', () => {
    expectFailure({ message: 'startup timeout' }, 'startup_timeout', true, false, 'Stream did not start in time')
    expectFailure(
      { message: 'stream timed out before first frame' },
      'startup_timeout',
      true,
      false,
      'Stream did not start in time',
    )
    expectFailure({ message: 'rebuffer timeout', timedOut: true }, 'stall', true, false, 'Playback stalled')
    expectFailure({ message: 'buffering stalled' }, 'stall', true, false, 'Playback stalled')
    expectFailure({ message: 'playback stall detected' }, 'stall', true, false, 'Playback stalled')
  })

  it('classifies manifest and segment context before generic errors', () => {
    expectFailure(
      { message: 'manifest load failed' },
      'manifest_error',
      true,
      false,
      'Stream manifest could not be loaded',
    )
    expectFailure(
      { message: 'manifest load timeout', httpStatus: 503 },
      'manifest_error',
      true,
      false,
      'Stream manifest could not be loaded',
    )
    expectFailure(
      { message: 'segment 404', httpStatus: 404 },
      'segment_error',
      true,
      false,
      'Media segment could not be loaded',
    )
    expectFailure(
      { message: 'segment request timeout', httpStatus: 503 },
      'segment_error',
      true,
      false,
      'Media segment could not be loaded',
    )
    expectFailure({ hlsDetails: 'fragLoadError' }, 'segment_error', true, false, 'Media segment could not be loaded')
  })

  it('classifies HTTP, regional, decoder, audio and network fields', () => {
    expectFailure({ httpStatus: 403 }, 'http_403', false, true, 'Source refused access (HTTP 403)')
    expectFailure({ httpStatus: 404 }, 'http_404', false, true, 'Source not found (HTTP 404)')
    expectFailure({ httpStatus: 429 }, 'http_429', true, false, 'Source is rate limiting (HTTP 429)')
    expectFailure({ httpStatus: 503 }, 'http_5xx', true, false, 'Source server error')
    expectFailure(
      { message: 'geo-blocked in your region' },
      'regional_restriction',
      false,
      true,
      'Restricted in this region',
    )
    expectFailure(
      { message: 'decoder init failed' },
      'decoder_error',
      true,
      false,
      'This device could not decode the stream',
    )
    expectFailure({ message: 'audio init failed' }, 'audio_error', true, false, 'Audio could not be initialised')
    expectFailure({ message: 'network interruption' }, 'network', true, false, 'Network interruption')
  })

  it('distinguishes expired URLs from authentication and access failures', () => {
    expectFailure(
      { message: 'HTTP 403 expired URL', httpStatus: 403 },
      'expired_url',
      true,
      false,
      'Stream URL expired',
    )
    expectFailure({ message: 'expired source URL' }, 'expired_url', true, false, 'Stream URL expired')
    expectFailure({ message: 'HTTP 403' }, 'http_403', false, true, 'Source refused access (HTTP 403)')
    expectFailure({ message: 'token expired' }, 'auth', false, true, 'Source requires authentication')
  })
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

  it('marks permanent playback failures invalid and skips them on later routes', async () => {
    const validator = vi.fn<StreamValidator>(async () => ({ kind: 'valid', format: 'hls' }))
    const router = new StreamRouter(validator)
    const recovery = new PlaybackRecoveryController(router)
    const sources = [src('https://a.test/1.m3u8', true), src('https://b.test/2.m3u8')]
    await recovery.recover(
      'chan',
      sources,
      'https://a.test/1.m3u8',
      { httpStatus: 404 },
      new AbortController().signal,
    )
    expect(router.healthOf('https://a.test/1.m3u8').permanentlyInvalid).toBe(true)

    await router.route('another-channel', sources, new AbortController().signal)
    expect(validator).toHaveBeenCalledTimes(2)
    expect(validator.mock.calls.every(([source]) => source.url !== 'https://a.test/1.m3u8')).toBe(true)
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
