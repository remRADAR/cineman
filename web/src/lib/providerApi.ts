export type ProviderHeaders = Record<string, string>

export interface ProviderSubtitle {
  url: string
  language?: string
  name?: string
  headers?: ProviderHeaders
}

export interface ProviderStream {
  provider: string
  name?: string
  title?: string
  description?: string
  url: string
  quality?: string
  size?: string
  language?: string
  type?: string
  headers?: ProviderHeaders
  subtitles?: ProviderSubtitle[]
  clearKeys?: string
  behaviorHints?: {
    notWebReady?: boolean
    bingeGroup?: string
    streamType?: string
    skipIntroSeconds?: number
  }
}

export interface NativeStreamItem {
  title?: string
  name?: string
  description?: string
  url?: string
  quality?: string
  size?: string
  language?: string
  provider?: string
  type?: string
  headers?: ProviderHeaders
  subtitles?: ProviderSubtitle[]
  clearKeys?: string
  behaviorHints?: ProviderStream['behaviorHints']
}

export interface NativeStreamsResponse {
  groups?: Array<{ providerId: string; streams?: NativeStreamItem[] }>
  errors?: string[]
}

export interface ResolvedStream {
  provider: string
  name?: string
  title?: string
  description?: string
  url?: string
  quality?: string
  size?: string
  language?: string
  type?: string
  headers?: ProviderHeaders
  subtitles?: ProviderSubtitle[]
  clearKeys?: string
  behaviorHints?: ProviderStream['behaviorHints']
}

export function playableUrl(raw: string | undefined): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

export function nativeStreamsEndpoint(base: string, tmdbId: number, mediaType: 'movie' | 'series', season: number, episode: number): string {
  const url = new URL(`${base.replace(/\/+$/, '')}/v1/native/streams`)
  url.searchParams.set('tmdbId', String(tmdbId))
  url.searchParams.set('type', mediaType === 'movie' ? 'movie' : 'tv')
  if (mediaType === 'series') {
    url.searchParams.set('season', String(season))
    url.searchParams.set('episode', String(episode))
  }
  return url.toString()
}

function mapStream(item: NativeStreamItem | ResolvedStream, fallbackProvider: string): ProviderStream | null {
  const url = playableUrl(item.url)
  if (!url) return null
  return {
    provider: item.provider || fallbackProvider.replace(/^cinemaos-/, ''),
    name: item.name,
    title: item.title,
    description: item.description,
    url,
    quality: item.quality,
    size: item.size,
    language: item.language,
    type: item.type,
    headers: item.headers,
    subtitles: item.subtitles,
    clearKeys: item.clearKeys,
    behaviorHints: item.behaviorHints,
  }
}

export function mapNativeStreams(response: NativeStreamsResponse): { streams: ProviderStream[]; failures: string[] } {
  const streams: ProviderStream[] = []
  for (const group of response.groups ?? []) {
    for (const item of group.streams ?? []) {
      const mapped = mapStream(item, group.providerId)
      if (mapped) streams.push(mapped)
    }
  }
  return { streams, failures: response.errors ?? [] }
}

export function mapResolvedStreams(items: ResolvedStream[]): ProviderStream[] {
  return items.flatMap((item) => {
    const mapped = mapStream(item, item.provider)
    return mapped ? [mapped] : []
  })
}

export function rankProviderStreams(streams: ProviderStream[]): ProviderStream[] {
  const qualityRank = (quality?: string) => {
    const value = quality?.match(/(\d{3,4})p?/i)?.[1]
    return value ? 4000 - Number(value) : 2000
  }
  const providerOrder = new Map<string, number>()
  for (const stream of streams) {
    if (!providerOrder.has(stream.provider)) providerOrder.set(stream.provider, providerOrder.size)
  }
  return streams
    .map((stream, index) => ({ stream, index }))
    .sort((a, b) => {
      const aUnsupported = a.stream.behaviorHints?.notWebReady || Boolean(a.stream.clearKeys) ? 1 : 0
      const bUnsupported = b.stream.behaviorHints?.notWebReady || Boolean(b.stream.clearKeys) ? 1 : 0
      return aUnsupported - bUnsupported ||
        (providerOrder.get(a.stream.provider) ?? 0) - (providerOrder.get(b.stream.provider) ?? 0) ||
        qualityRank(a.stream.quality) - qualityRank(b.stream.quality) || a.index - b.index
    })
    .map(({ stream }) => stream)
}

export function providerFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/HTTP 401|HTTP 403|unauthorized|authentication/i.test(message)) return 'Provider authentication failed. Check the provider credentials or subscription.'
  if (/HTTP 404|not found|no streams/i.test(message)) return 'No streams were found for this title and episode.'
  if (/HTTP 5\d\d|unavailable|timeout|timed out/i.test(message)) return 'The provider is temporarily unavailable. Try another source or retry later.'
  if (/JSON|invalid response|manifest/i.test(message)) return 'The provider returned an invalid response.'
  return message || 'Provider lookup failed.'
}
