/**
 * Playback failure classification and bounded recovery.
 *
 * A source is only "healthy" after real playback evidence. When the player
 * reports a failure the source is marked unhealthy, the failure is classified,
 * and the next untried candidate is routed. Recovery is bounded: once the
 * candidates are exhausted (or the attempt budget is spent) the caller shows a
 * meaningful final error instead of retrying forever.
 */
import type { RouteResult, StreamSource } from './types'
import type { StreamRouter } from './streamRouter'

export type PlaybackFailureKind =
  | 'startup_timeout'
  | 'manifest_error'
  | 'segment_error'
  | 'decoder_error'
  | 'audio_error'
  | 'stall'
  | 'network'
  | 'http_403'
  | 'http_404'
  | 'http_429'
  | 'http_5xx'
  | 'expired_url'
  | 'auth'
  | 'regional_restriction'
  | 'unknown'

export interface PlaybackFailure {
  kind: PlaybackFailureKind
  /** Worth trying another source. */
  retryable: boolean
  /** The source itself is dead (do not retry it). */
  permanent: boolean
  reason: string
}

export interface PlaybackErrorInput {
  message?: string
  /** HTMLMediaElement.error.code: 1 aborted, 2 network, 3 decode, 4 src not supported */
  mediaErrorCode?: number | null
  /** HTTP status observed for the manifest/segment, when known. */
  httpStatus?: number | null
  /** hls.js fatal details string, e.g. "manifestLoadError". */
  hlsDetails?: string | null
  timedOut?: boolean
}

const REGION_RE = /geo[- ]?block|not available in your (country|region)|regional restriction|outside .* region/i
const MANIFEST_RE = /manifest/i
const SEGMENT_RE = /segment|frag/i
const DECODER_RE = /decod|MEDIA_ERR_DECODE/i
const AUDIO_RE = /audio/i
const STALL_RE = /stall|buffer|rebuffer/i
const AUTH_RE = /401|unauthori[sz]ed|forbidden|token expired|signature expired/i
const EXPIRED_RE = /expired|stale|no longer valid/i
const EXPIRED_URL_RE = /url|uri|source|stream|HTTP 403|\b403\b/i
const HTTP_403_RE = /HTTP 403|\b403\b/i
const HTTP_404_RE = /HTTP 404|\b404\b/i
const HTTP_429_RE = /HTTP 429|\b429\b/i
const HTTP_5XX_RE = /HTTP 5\d\d/i
const TIMEOUT_RE = /timeout|timed out/i
const NETWORK_RE = /network|MEDIA_ERR_NETWORK/i

/** Classify a player failure into a recovery decision. */
export function classifyPlaybackError(input: PlaybackErrorInput): PlaybackFailure {
  const message = input.message ?? ''
  const details = input.hlsDetails ?? ''
  const status = input.httpStatus ?? null
  const text = `${message} ${details}`
  const has403 = status === 403 || HTTP_403_RE.test(text)

  if (REGION_RE.test(text)) {
    return { kind: 'regional_restriction', retryable: false, permanent: true, reason: 'Restricted in this region' }
  }
  if (MANIFEST_RE.test(text)) {
    return { kind: 'manifest_error', retryable: true, permanent: false, reason: 'Stream manifest could not be loaded' }
  }
  if (SEGMENT_RE.test(text)) {
    return { kind: 'segment_error', retryable: true, permanent: false, reason: 'Media segment could not be loaded' }
  }
  if (DECODER_RE.test(text) || input.mediaErrorCode === 3) {
    return { kind: 'decoder_error', retryable: true, permanent: false, reason: 'This device could not decode the stream' }
  }
  if (AUDIO_RE.test(text)) {
    return { kind: 'audio_error', retryable: true, permanent: false, reason: 'Audio could not be initialised' }
  }
  if (STALL_RE.test(text)) {
    return { kind: 'stall', retryable: true, permanent: false, reason: 'Playback stalled' }
  }
  if (EXPIRED_RE.test(text) && (EXPIRED_URL_RE.test(text) || has403)) {
    return { kind: 'expired_url', retryable: true, permanent: false, reason: 'Stream URL expired' }
  }
  if (has403) {
    return { kind: 'http_403', retryable: false, permanent: true, reason: 'Source refused access (HTTP 403)' }
  }
  if (status === 401 || AUTH_RE.test(text)) {
    return { kind: 'auth', retryable: false, permanent: true, reason: 'Source requires authentication' }
  }
  if (status === 404 || HTTP_404_RE.test(text)) {
    return { kind: 'http_404', retryable: false, permanent: true, reason: 'Source not found (HTTP 404)' }
  }
  if (status === 429 || HTTP_429_RE.test(text)) {
    return { kind: 'http_429', retryable: true, permanent: false, reason: 'Source is rate limiting (HTTP 429)' }
  }
  if ((status !== null && status >= 500) || HTTP_5XX_RE.test(text)) {
    return { kind: 'http_5xx', retryable: true, permanent: false, reason: 'Source server error' }
  }
  if (EXPIRED_RE.test(text)) {
    return { kind: 'expired_url', retryable: true, permanent: false, reason: 'Stream URL expired' }
  }
  if (input.timedOut || TIMEOUT_RE.test(text)) {
    return { kind: 'startup_timeout', retryable: true, permanent: false, reason: 'Stream did not start in time' }
  }
  if (input.mediaErrorCode === 2 || NETWORK_RE.test(text)) {
    return { kind: 'network', retryable: true, permanent: false, reason: 'Network interruption' }
  }
  if (input.mediaErrorCode === 4) {
    return { kind: 'manifest_error', retryable: true, permanent: false, reason: 'Stream format not supported' }
  }
  return { kind: 'unknown', retryable: true, permanent: false, reason: message || 'Playback failed' }
}

export interface RecoveryPolicy {
  /** Maximum number of source replacements for one channel selection. */
  maxRecoveryAttempts: number
}

export const DEFAULT_RECOVERY_POLICY: RecoveryPolicy = { maxRecoveryAttempts: 3 }

export interface RecoveryOutcome {
  route: RouteResult | null
  attempts: number
  exhausted: boolean
  lastFailure: PlaybackFailure | null
}

/**
 * Drives source replacement for one channel selection. The caller resets it
 * whenever the user selects a channel; a stale selection must not reuse it.
 */
export class PlaybackRecoveryController {
  private tried = new Set<string>()
  private attempts = 0
  private lastFailure: PlaybackFailure | null = null

  constructor(
    private readonly router: StreamRouter,
    private readonly policy: RecoveryPolicy = DEFAULT_RECOVERY_POLICY,
  ) {}

  reset(): void {
    this.tried.clear()
    this.attempts = 0
    this.lastFailure = null
  }

  /** Record the source that just failed and route the next untried candidate. */
  async recover(
    channelId: string,
    sources: StreamSource[],
    failedUrl: string,
    input: PlaybackErrorInput,
    signal: AbortSignal,
  ): Promise<RecoveryOutcome> {
    const failure = classifyPlaybackError(input)
    this.lastFailure = failure
    this.tried.add(failedUrl)
    this.router.recordPlaybackOutcome(failedUrl, false, failure.kind, failure.permanent)

    if (this.attempts >= this.policy.maxRecoveryAttempts) {
      return { route: null, attempts: this.attempts, exhausted: true, lastFailure: failure }
    }
    const remaining = sources.filter((s) => !this.tried.has(s.url))
    if (remaining.length === 0) {
      return { route: null, attempts: this.attempts, exhausted: true, lastFailure: failure }
    }
    this.attempts += 1
    const route = await this.router.routeFresh(channelId, remaining, signal, this.tried)
    if (route) this.tried.add(route.source.url)
    return { route, attempts: this.attempts, exhausted: route === null, lastFailure: failure }
  }

  get triedUrls(): string[] {
    return [...this.tried]
  }

  get lastFailureKind(): PlaybackFailureKind | null {
    return this.lastFailure?.kind ?? null
  }
}
