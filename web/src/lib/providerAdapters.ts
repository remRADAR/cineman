/**
 * Provider adapters: the only places a channel's candidate sources may come from.
 *
 * Adapters never invent URLs. Each one resolves candidates from a source that
 * actually exists in the app:
 *  - the bundled/upstream channel snapshot (one URL per channel)
 *  - alternates supplied by an imported M3U playlist
 *  - the provider-service gateway, when a channel carries a provider reference
 *
 * A channel with one URL therefore has one candidate; failover only works where
 * a real alternative exists, and the UI says so instead of pretending.
 */
import type { LiveTvChannel, StreamFormat, StreamSource } from './types'

export type AvailabilityClass =
  | 'verified_playable'
  | 'untested'
  | 'degraded'
  | 'unavailable'
  | 'regionally_restricted'

export interface ChannelCandidate {
  source: StreamSource
  provider: string
  format: StreamFormat
  priority: number
  availability: AvailabilityClass
}

export interface ProviderAdapter {
  readonly id: string
  /** Resolve authorized candidates for a channel. Never fabricates URLs. */
  resolve(channel: LiveTvChannel, region: string | null): ChannelCandidate[]
}

export function detectFormatFromUrl(url: string): StreamFormat {
  const path = url.split('?')[0].split('#')[0].toLowerCase()
  if (path.includes('.m3u8')) return 'hls'
  if (path.endsWith('.mpd')) return 'dash'
  if (/\.(mp4|webm|mkv|ts)$/.test(path)) return 'progressive'
  return 'unknown'
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return 'unknown'
  }
}

/** The channel's own snapshot URL. Always present, always lowest priority. */
export class SnapshotProviderAdapter implements ProviderAdapter {
  readonly id = 'snapshot'

  resolve(channel: LiveTvChannel): ChannelCandidate[] {
    if (!channel.streamUrl) return []
    return [
      {
        source: {
          url: channel.streamUrl,
          headers: channel.sourceHeaders,
          label: channel.name,
          isPrimary: true,
        },
        provider: `snapshot:${hostOf(channel.streamUrl)}`,
        format: detectFormatFromUrl(channel.streamUrl),
        priority: 10,
        availability: channel.isOffline ? 'unavailable' : channel.isVerifiedLive ? 'verified_playable' : 'untested',
      },
    ]
  }
}

/** Alternates a user's imported playlist supplied for the same channel. */
export class PlaylistAlternatesAdapter implements ProviderAdapter {
  readonly id = 'playlist'

  constructor(private readonly alternates: Map<string, StreamSource[]> = new Map()) {}

  resolve(channel: LiveTvChannel): ChannelCandidate[] {
    const list = this.alternates.get(channel.id) ?? []
    return list
      .filter((s) => s.url && s.url !== channel.streamUrl)
      .map((source, index) => ({
        source: { ...source, isPrimary: false },
        provider: `playlist:${hostOf(source.url)}`,
        format: detectFormatFromUrl(source.url),
        priority: 20 + index,
        availability: 'untested' as AvailabilityClass,
      }))
  }
}

export interface ResolvedCandidates {
  channelId: string
  candidates: ChannelCandidate[]
  /** True when more than one authorized candidate exists. */
  hasFailover: boolean
}

/** Runs every adapter and de-duplicates by URL, keeping the best priority. */
export function resolveCandidates(
  channel: LiveTvChannel,
  adapters: ProviderAdapter[],
  region: string | null = null,
): ResolvedCandidates {
  const byUrl = new Map<string, ChannelCandidate>()
  for (const adapter of adapters) {
    for (const candidate of adapter.resolve(channel, region)) {
      const existing = byUrl.get(candidate.source.url)
      if (!existing || candidate.priority < existing.priority) byUrl.set(candidate.source.url, candidate)
    }
  }
  const candidates = [...byUrl.values()].sort((a, b) => a.priority - b.priority)
  return { channelId: channel.id, candidates, hasFailover: candidates.length > 1 }
}

export function defaultAdapters(alternates: Map<string, StreamSource[]> = new Map()): ProviderAdapter[] {
  return [new SnapshotProviderAdapter(), new PlaylistAlternatesAdapter(alternates)]
}
