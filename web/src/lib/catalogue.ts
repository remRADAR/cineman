/**
 * Snapshot catalogue — same contract as LiveTvRepository.kt:
 * https://raw.githubusercontent.com/remRADAR/iPMan/main/public/channels-snapshot.json
 */
import type { LiveTvChannel, LiveTvChannelSnapshot } from './types'

export const SNAPSHOT_URL =
  'https://raw.githubusercontent.com/remRADAR/iPMan/main/public/channels-snapshot.json'

const CACHE_KEY = 'ipman.snapshot.v1'
const CACHE_TTL_MS = 6 * 60 * 60 * 1000

export function snapshotToChannels(snapshot: LiveTvChannelSnapshot): LiveTvChannel[] {
  const verified = new Set(snapshot.verifiedLiveChannelIds)
  const offline = new Set(snapshot.offlineChannelIds)
  return snapshot.channels.map((c) => ({
    id: c.id,
    name: c.name,
    streamUrl: c.url,
    sourceHeaders: {},
    group: c.group || 'Popular',
    logoUrl: c.logo,
    tvgId: null,
    tvgName: null,
    country: c.country,
    countryCode: null,
    city: null,
    region: null,
    language: c.language ?? 'English',
    quality: c.quality ?? 'HD',
    isFavorite: false,
    featured: c.featured,
    description: c.description,
    backdropUrl: c.backdrop,
    website: c.website,
    network: c.network,
    playlistId: null,
    isOffline: offline.has(c.id),
    isVerifiedLive: verified.has(c.id),
  }))
}

export async function loadCatalogue(signal?: AbortSignal): Promise<LiveTvChannel[]> {
  try {
    const cached = localStorage.getItem(CACHE_KEY)
    if (cached) {
      const parsed = JSON.parse(cached) as { at: number; snapshot: LiveTvChannelSnapshot }
      if (Date.now() - parsed.at < CACHE_TTL_MS) return snapshotToChannels(parsed.snapshot)
    }
  } catch {
    /* ignore corrupt cache */
  }
  const res = await fetch(SNAPSHOT_URL, { signal, cache: 'no-store' })
  if (!res.ok) throw new Error(`Snapshot fetch failed: HTTP ${res.status}`)
  const snapshot = (await res.json()) as LiveTvChannelSnapshot
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), snapshot }))
  } catch {
    /* storage full or unavailable */
  }
  return snapshotToChannels(snapshot)
}
