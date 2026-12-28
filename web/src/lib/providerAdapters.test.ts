import { describe, expect, it } from 'vitest'
import { defaultAdapters, resolveCandidates, SnapshotProviderAdapter } from './providerAdapters'
import { rankCandidates, selectEndpoint, EMPTY_ROUTING } from './regionalRouting'
import type { LiveTvChannel, StreamSource } from './types'

const channel = (over: Partial<LiveTvChannel> = {}): LiveTvChannel => ({
  id: 'c1',
  name: 'Channel One',
  streamUrl: 'https://a.test/live.m3u8',
  sourceHeaders: {},
  group: 'News',
  logoUrl: null,
  tvgId: null,
  tvgName: null,
  country: 'Nigeria',
  countryCode: 'NG',
  city: null,
  region: null,
  language: 'English',
  quality: 'HD',
  isFavorite: false,
  featured: false,
  description: null,
  backdropUrl: null,
  website: null,
  network: null,
  playlistId: null,
  isOffline: false,
  isVerifiedLive: false,
  ...over,
})

describe('provider adapters', () => {
  it('resolves the snapshot URL as the only candidate when no alternate exists', () => {
    const resolved = resolveCandidates(channel(), defaultAdapters())
    expect(resolved.candidates).toHaveLength(1)
    expect(resolved.hasFailover).toBe(false)
    expect(resolved.candidates[0].format).toBe('hls')
  })

  it('adds playlist alternates and reports failover', () => {
    const alternates = new Map<string, StreamSource[]>([
      ['c1', [{ url: 'https://b.test/live.m3u8', headers: {}, label: 'alt', isPrimary: false }]],
    ])
    const resolved = resolveCandidates(channel(), defaultAdapters(alternates))
    expect(resolved.candidates).toHaveLength(2)
    expect(resolved.hasFailover).toBe(true)
    expect(resolved.candidates[0].source.url).toBe('https://a.test/live.m3u8')
  })

  it('never invents a URL for a channel with no stream', () => {
    const resolved = resolveCandidates(channel({ streamUrl: '' }), defaultAdapters())
    expect(resolved.candidates).toHaveLength(0)
  })

  it('marks offline channels unavailable', () => {
    const [candidate] = new SnapshotProviderAdapter().resolve(channel({ isOffline: true }))
    expect(candidate.availability).toBe('unavailable')
  })
})

describe('regional routing', () => {
  it('returns null when no endpoint is configured', () => {
    expect(selectEndpoint(EMPTY_ROUTING, 'NG')).toBeNull()
  })

  it('selects the healthiest lowest-latency authorized endpoint', () => {
    const endpoint = selectEndpoint(
      {
        viewerRegion: 'NG',
        endpoints: [
          { id: 'a', region: 'NG', baseUrl: 'https://a', serves: ['NG'], latencyMs: 90, healthy: true },
          { id: 'b', region: 'NG', baseUrl: 'https://b', serves: ['NG'], latencyMs: 40, healthy: true },
          { id: 'c', region: 'NG', baseUrl: 'https://c', serves: ['NG'], latencyMs: 10, healthy: false },
          { id: 'd', region: 'ZA', baseUrl: 'https://d', serves: ['ZA'], latencyMs: 5, healthy: true },
        ],
      },
      'NG',
    )
    expect(endpoint?.id).toBe('b')
  })

  it('ranks verified playable above untested and demotes restricted sources', () => {
    const ranked = rankCandidates([
      { source: { url: 'https://r.test', headers: {}, label: 'r', isPrimary: false }, provider: 'p', format: 'hls', priority: 1, availability: 'regionally_restricted' },
      { source: { url: 'https://u.test', headers: {}, label: 'u', isPrimary: false }, provider: 'p', format: 'hls', priority: 2, availability: 'untested' },
      { source: { url: 'https://v.test', headers: {}, label: 'v', isPrimary: false }, provider: 'p', format: 'hls', priority: 3, availability: 'verified_playable' },
    ])
    expect(ranked.map((c) => c.source.url)).toEqual(['https://v.test', 'https://u.test', 'https://r.test'])
  })
})
