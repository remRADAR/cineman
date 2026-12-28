/**
 * Bundled snapshot catalogue — kept in sync with LiveTvRepository.kt.
 * The local copy is the primary source; the upstream snapshot is a resilience fallback.
 */
import type { LiveTvChannel, LiveTvChannelSnapshot } from './types'

export const SNAPSHOT_URL = '/channels-snapshot.json'
const UPSTREAM_SNAPSHOT_URL =
  'https://raw.githubusercontent.com/remRADAR/iPMan/main/public/channels-snapshot.json'
const UPSTREAM_ASSET_BASE =
  'https://raw.githubusercontent.com/remRADAR/iPMan/main/public/'
const CACHE_KEY = 'ipman.snapshot.v1'
const CACHE_TTL_MS = 6 * 60 * 60 * 1000

function isSnapshot(value: unknown): value is LiveTvChannelSnapshot {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<LiveTvChannelSnapshot>
  return Array.isArray(candidate.channels) &&
    Array.isArray(candidate.verifiedLiveChannelIds) &&
    Array.isArray(candidate.offlineChannelIds) &&
    typeof candidate.totalChannels === 'number' &&
    candidate.channels.length > 0
}

export function snapshotToChannels(snapshot: LiveTvChannelSnapshot): LiveTvChannel[] {
  const verified = new Set(snapshot.verifiedLiveChannelIds)
  const offline = new Set(snapshot.offlineChannelIds)
  return snapshot.channels.map((c) => ({
    id: c.id,
    name: c.name,
    streamUrl: c.url,
    sourceHeaders: {},
    group: c.group || 'Popular',
    logoUrl: c.logo
      ? c.logo.startsWith('/')
        ? new URL(c.logo.slice(1), UPSTREAM_ASSET_BASE).toString()
        : c.logo
      : null,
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

async function fetchSnapshot(url: string, signal?: AbortSignal): Promise<LiveTvChannelSnapshot> {
  const response = await fetch(url, { signal, cache: 'no-store' })
  if (!response.ok) throw new Error(`Snapshot fetch failed: HTTP ${response.status}`)
  const value: unknown = await response.json()
  if (!isSnapshot(value)) throw new Error('The channel snapshot is invalid or empty.')
  return value
}

export async function loadCatalogue(signal?: AbortSignal): Promise<LiveTvChannel[]> {
  try {
    const cached = localStorage.getItem(CACHE_KEY)
    if (cached) {
      const parsed = JSON.parse(cached) as { at: number; snapshot: LiveTvChannelSnapshot }
      if (
        Date.now() - parsed.at < CACHE_TTL_MS &&
        isSnapshot(parsed.snapshot)
      ) return snapshotToChannels(parsed.snapshot)
    }
  } catch {
    /* Ignore unavailable storage and corrupt/expired cache. */
  }

  let snapshot: LiveTvChannelSnapshot
  try {
    snapshot = await fetchSnapshot(SNAPSHOT_URL, signal)
  } catch (localError) {
    if (signal?.aborted) throw localError
    snapshot = await fetchSnapshot(UPSTREAM_SNAPSHOT_URL, signal)
  }

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), snapshot }))
  } catch {
    /* Storage may be full or unavailable; the bundled snapshot still works. */
  }
  return snapshotToChannels(snapshot)
}
