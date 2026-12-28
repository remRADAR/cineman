/**
 * Regional routing policy.
 *
 * iPMAN TV routes only to endpoints that are explicitly configured and
 * authorized. There is no proxy rotation, no location spoofing and no attempt
 * to defeat a broadcaster's regional restriction: a restricted source is
 * classified as such and the engine looks for another authorized candidate.
 */
import type { ChannelCandidate } from './providerAdapters'

export interface RegionalEndpoint {
  /** Stable id, e.g. "ng-lagos-1". */
  id: string
  /** ISO-3166 alpha-2 region the endpoint serves. */
  region: string
  /** Base URL of the authorized endpoint. */
  baseUrl: string
  /** Regions this endpoint is allowed to serve. */
  serves: string[]
  /** Measured latency in ms, when known. */
  latencyMs: number | null
  healthy: boolean
}

export interface RegionalRoutingPolicy {
  /** Region the viewer is in, when known. */
  viewerRegion: string | null
  /** Endpoints explicitly configured for this deployment. */
  endpoints: RegionalEndpoint[]
}

export const EMPTY_ROUTING: RegionalRoutingPolicy = { viewerRegion: null, endpoints: [] }

/**
 * Pick the best authorized endpoint for a region: healthy first, then lowest
 * measured latency. Returns null when nothing is configured — the caller then
 * uses the source URL directly rather than inventing a gateway.
 */
export function selectEndpoint(policy: RegionalRoutingPolicy, region: string | null): RegionalEndpoint | null {
  const target = region ?? policy.viewerRegion
  const eligible = policy.endpoints.filter(
    (e) => e.healthy && (target === null || e.serves.includes(target) || e.serves.includes('*')),
  )
  if (eligible.length === 0) return null
  return [...eligible].sort((a, b) => {
    const la = a.latencyMs ?? Number.MAX_SAFE_INTEGER
    const lb = b.latencyMs ?? Number.MAX_SAFE_INTEGER
    return la - lb
  })[0]
}

/**
 * Rank candidates for a viewer region. Verified-playable sources win, then
 * sources whose provider is known-good, then lower latency, then format
 * compatibility. Regionally restricted candidates are demoted, never bypassed.
 */
export function rankCandidates(
  candidates: ChannelCandidate[],
  opts: { viewerRegion: string | null; preferredFormats?: string[]; latencyByUrl?: Map<string, number> } = {
    viewerRegion: null,
  },
): ChannelCandidate[] {
  const preferred = new Set(opts.preferredFormats ?? ['hls', 'dash', 'progressive'])
  const availabilityScore = (c: ChannelCandidate): number => {
    switch (c.availability) {
      case 'verified_playable':
        return 4
      case 'untested':
        return 3
      case 'degraded':
        return 2
      case 'regionally_restricted':
        return 1
      case 'unavailable':
        return 0
    }
  }
  return [...candidates].sort((a, b) => {
    const av = availabilityScore(b) - availabilityScore(a)
    if (av !== 0) return av
    const fa = preferred.has(a.format) ? 1 : 0
    const fb = preferred.has(b.format) ? 1 : 0
    if (fa !== fb) return fb - fa
    const la = opts.latencyByUrl?.get(a.source.url) ?? Number.MAX_SAFE_INTEGER
    const lb = opts.latencyByUrl?.get(b.source.url) ?? Number.MAX_SAFE_INTEGER
    if (la !== lb) return la - lb
    return a.priority - b.priority
  })
}
