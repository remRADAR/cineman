/**
 * Port of commonMain streaming/StreamRouter.kt (policy only).
 * Browser differences: validation is a ranged fetch (CORS permitting) and
 * format detection is content-type + magic bytes. Candidates come only from
 * the channel URL and playlist-supplied alternates — never invented.
 */
import type { RouteResult, SourceHealth, StreamFormat, StreamSource, StreamValidation } from './types'

export interface StreamRouterPolicy {
  maxAttempts: number
  baseBackoffMs: number
  maxBackoffMs: number
  cacheTtlMs: number
  requestTimeoutMs: number
}

export const DEFAULT_POLICY: StreamRouterPolicy = {
  maxAttempts: 3,
  baseBackoffMs: 250,
  maxBackoffMs: 2000,
  cacheTtlMs: 5 * 60 * 1000,
  requestTimeoutMs: 4000,
}

export type StreamValidator = (source: StreamSource, signal: AbortSignal) => Promise<StreamValidation>

export function detectStreamFormat(contentType: string, body: string): StreamFormat {
  const ct = contentType.toLowerCase()
  if (ct.includes('mpegurl') || body.trimStart().startsWith('#EXTM3U')) return 'hls'
  if (ct.includes('dash+xml') || body.trimStart().startsWith('<MPD')) return 'dash'
  if (ct.startsWith('video/')) return 'progressive'
  return 'unknown'
}

/**
 * Read only a small prefix from a response body. Some broadcasters ignore Range
 * and return the complete media playlist or stream; response.text() would buffer
 * that entire body before slicing it. Stop pulling as soon as the probe budget is met.
 */
async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ''

  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    while (totalBytes < maxBytes) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const remaining = maxBytes - totalBytes
      const prefix = value.byteLength > remaining ? value.subarray(0, remaining) : value
      if (prefix.byteLength > 0) {
        chunks.push(prefix)
        totalBytes += prefix.byteLength
      }
      if (value.byteLength >= remaining) break
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // The request may already have been aborted or the stream closed.
    }
    reader.releaseLock()
  }

  const bytes = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(bytes)
}

/** Browser validator: one bounded ranged GET. */
export function createHttpStreamValidator(policy: StreamRouterPolicy = DEFAULT_POLICY): StreamValidator {
  return async (source, signal) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), policy.requestTimeoutMs)
    const onAbort = () => controller.abort()
    signal.addEventListener('abort', onAbort)
    try {
      const res = await fetch(source.url, {
        method: 'GET',
        headers: { ...source.headers, Range: 'bytes=0-2047' },
        signal: controller.signal,
        redirect: 'follow',
        cache: 'no-store',
      })
      if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410) {
        return { kind: 'permanent', reason: `HTTP ${res.status}` }
      }
      if (res.status === 408 || res.status === 429 || res.status >= 500) {
        return { kind: 'retryable', reason: `HTTP ${res.status}` }
      }
      if (!res.ok && res.status !== 206) return { kind: 'retryable', reason: `HTTP ${res.status}` }
      const body = await readBoundedText(res, 2048)
      const format = detectStreamFormat(res.headers.get('content-type') ?? '', body)
      if (format === 'unknown' && /<html/i.test(body)) {
        return { kind: 'permanent', reason: 'HTML response, not a stream' }
      }
      return { kind: 'valid', format }
    } catch (e) {
      if (signal.aborted) return { kind: 'retryable', reason: 'cancelled' }
      return { kind: 'retryable', reason: e instanceof Error ? e.message : 'network error' }
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
    }
  }
}

export class StreamRouter {
  private health = new Map<string, SourceHealth>()
  private cache = new Map<string, { at: number; result: RouteResult }>()

  constructor(
    private readonly validator: StreamValidator,
    private readonly policy: StreamRouterPolicy = DEFAULT_POLICY,
    private readonly now: () => number = () => Date.now(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  healthOf(url: string): SourceHealth {
    return (
      this.health.get(url) ?? {
        url,
        successes: 0,
        failures: 0,
        consecutiveFailures: 0,
        permanentlyInvalid: false,
        lastFailureAt: null,
        lastSuccessAt: null,
        lastLatencyMs: null,
      }
    )
  }

  private ordered(sources: StreamSource[]): StreamSource[] {
    return [...sources].sort((a, b) => {
      const ha = this.healthOf(a.url)
      const hb = this.healthOf(b.url)
      if (ha.permanentlyInvalid !== hb.permanentlyInvalid) return ha.permanentlyInvalid ? 1 : -1
      if (ha.consecutiveFailures !== hb.consecutiveFailures) return ha.consecutiveFailures - hb.consecutiveFailures
      // Verified-playable sources outrank untried ones; untried outrank failing.
      const sa = ha.successes > 0 ? 1 : 0
      const sb = hb.successes > 0 ? 1 : 0
      if (sa !== sb) return sb - sa
      // Lower measured latency wins among equally healthy sources.
      const la = ha.lastLatencyMs ?? Number.MAX_SAFE_INTEGER
      const lb = hb.lastLatencyMs ?? Number.MAX_SAFE_INTEGER
      if (la !== lb) return la - lb
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1
      return 0
    })
  }

  async route(channelId: string, sources: StreamSource[], signal: AbortSignal): Promise<RouteResult | null> {
    const cached = this.cache.get(channelId)
    if (cached && this.now() - cached.at < this.policy.cacheTtlMs) {
      return { ...cached.result, fromCache: true }
    }
    const started = this.now()
    let attempts = 0
    for (const source of this.ordered(sources)) {
      if (this.healthOf(source.url).permanentlyInvalid) continue
      for (let i = 0; i < this.policy.maxAttempts; i++) {
        if (signal.aborted) return null
        attempts += 1
        const t0 = this.now()
        const result = await this.validator(source, signal)
        if (signal.aborted) return null
        if (result.kind === 'valid') {
          this.recordSuccess(source.url, this.now() - t0)
          const route: RouteResult = {
            source,
            format: result.format,
            attempts,
            fromCache: false,
            resolutionMs: this.now() - started,
          }
          this.cache.set(channelId, { at: this.now(), result: route })
          return route
        }
        if (result.kind === 'permanent') {
          this.recordPermanent(source.url)
          break
        }
        this.recordFailure(source.url)
        if (i < this.policy.maxAttempts - 1) {
          const backoff = Math.min(this.policy.maxBackoffMs, this.policy.baseBackoffMs * 2 ** i)
          await this.sleep(backoff + Math.random() * backoff * 0.25)
        }
      }
    }
    return null
  }

  recordSuccess(url: string, latencyMs: number): void {
    const h = this.healthOf(url)
    this.health.set(url, {
      ...h,
      successes: h.successes + 1,
      consecutiveFailures: 0,
      permanentlyInvalid: false,
      lastSuccessAt: this.now(),
      lastLatencyMs: latencyMs,
    })
    this.invalidateFor(url)
  }

  recordFailure(url: string): void {
    const h = this.healthOf(url)
    this.health.set(url, {
      ...h,
      failures: h.failures + 1,
      consecutiveFailures: h.consecutiveFailures + 1,
      lastFailureAt: this.now(),
    })
    this.invalidateFor(url)
  }

  recordPermanent(url: string): void {
    const h = this.healthOf(url)
    this.health.set(url, {
      ...h,
      failures: h.failures + 1,
      consecutiveFailures: h.consecutiveFailures + 1,
      permanentlyInvalid: true,
      lastFailureAt: this.now(),
    })
    this.invalidateFor(url)
  }

  /** Playback outcome from the player: failure invalidates the cached route. */
  recordPlaybackOutcome(url: string, ok: boolean, failureKind?: string, permanent = false): void {
    if (ok) {
      this.recordSuccess(url, this.healthOf(url).lastLatencyMs ?? 0)
    } else {
      if (permanent) this.recordPermanent(url)
      else this.recordFailure(url)
      if (failureKind) {
        const h = this.healthOf(url)
        this.health.set(url, { ...h, lastFailureKind: failureKind })
      }
    }
  }

  /**
   * Route again, ignoring the cached decision and any already-tried URLs.
   * Used by playback recovery after a source failed mid-playback.
   */
  async routeFresh(
    channelId: string,
    sources: StreamSource[],
    signal: AbortSignal,
    exclude: Set<string> = new Set(),
  ): Promise<RouteResult | null> {
    this.cache.delete(channelId)
    const candidates = sources.filter((s) => !exclude.has(s.url))
    if (candidates.length === 0) return null
    return this.route(channelId, candidates, signal)
  }

  private invalidateFor(url: string): void {
    for (const [channelId, entry] of this.cache) {
      if (entry.result.source.url === url) this.cache.delete(channelId)
    }
  }
}
