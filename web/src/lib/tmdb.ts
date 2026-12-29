/**
 * CinemaOS TMDB catalogue client (ADR-0001 step 5).
 * Same API contract as commonMain features/tmdb/TmdbService.kt:
 * https://api.themoviedb.org/3/...?api_key=... and image.tmdb.org/t/p/w500.
 * The key is supplied at build time via VITE_TMDB_API_KEY (never committed).
 */

export const TMDB_BASE = 'https://api.themoviedb.org/3'
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500'
export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280'

export type MediaType = 'movie' | 'tv'

export interface TmdbItem {
  id: number
  mediaType: MediaType
  title: string
  overview: string
  posterPath: string | null
  backdropPath: string | null
  voteAverage: number
  releaseDate: string | null
}

export interface TmdbSeasonSummary {
  id: number
  name: string
  seasonNumber: number
  episodeCount: number
  posterPath: string | null
}

export interface TmdbEpisode {
  id: number
  name: string
  overview: string
  episodeNumber: number
  seasonNumber: number
  airDate: string | null
  stillPath: string | null
  runtimeMinutes: number | null
}

export interface TmdbSeasonDetail {
  seasonNumber: number
  name: string
  episodes: TmdbEpisode[]
}

export interface TmdbDetail extends TmdbItem {
  genres: string[]
  runtimeMinutes: number | null
  seasons: number | null
  seasonSummaries: TmdbSeasonSummary[]
  status: string | null
  tagline: string | null
}

export interface TmdbRow {
  key: string
  title: string
  items: TmdbItem[]
}

export function tmdbApiKey(): string {
  const env = (import.meta as unknown as { env?: Record<string, string> }).env ?? {}
  return env.VITE_TMDB_API_KEY ?? ''
}

export function buildTmdbUrl(endpoint: string, apiKey: string, query: Record<string, string> = {}): string {
  const params = new URLSearchParams({ api_key: apiKey })
  for (const [k, v] of Object.entries(query)) if (v) params.set(k, v)
  return `${TMDB_BASE}/${endpoint.replace(/^\/+/, '')}?${params.toString()}`
}

export function posterUrl(path: string | null): string | null {
  return path ? `${TMDB_IMAGE_BASE}${path}` : null
}

export function backdropUrl(path: string | null): string | null {
  return path ? `${TMDB_BACKDROP_BASE}${path}` : null
}

interface RawTmdbItem {
  id: number
  media_type?: string
  title?: string
  name?: string
  overview?: string
  poster_path?: string | null
  backdrop_path?: string | null
  vote_average?: number
  release_date?: string
  first_air_date?: string
}

export function mapTmdbItem(raw: RawTmdbItem, fallbackType?: MediaType): TmdbItem {
  const mediaType: MediaType =
    raw.media_type === 'tv' || raw.media_type === 'movie'
      ? raw.media_type
      : fallbackType ?? (raw.title ? 'movie' : 'tv')
  return {
    id: raw.id,
    mediaType,
    title: raw.title ?? raw.name ?? 'Untitled',
    overview: raw.overview ?? '',
    posterPath: raw.poster_path ?? null,
    backdropPath: raw.backdrop_path ?? null,
    voteAverage: raw.vote_average ?? 0,
    releaseDate: raw.release_date ?? raw.first_air_date ?? null,
  }
}

export function mapTmdbDetail(raw: RawTmdbItem & {
  genres?: { name: string }[]
  runtime?: number | null
  number_of_seasons?: number | null
  seasons?: Array<{
    id: number
    name?: string
    season_number?: number
    episode_count?: number
    poster_path?: string | null
  }>
  status?: string | null
  tagline?: string | null
}, mediaType: MediaType): TmdbDetail {
  return {
    ...mapTmdbItem(raw, mediaType),
    genres: (raw.genres ?? []).map((g) => g.name),
    runtimeMinutes: raw.runtime ?? null,
    seasons: raw.number_of_seasons ?? null,
    seasonSummaries: (raw.seasons ?? []).map((season) => ({
      id: season.id,
      name: season.name ?? `Season ${season.season_number ?? 1}`,
      seasonNumber: season.season_number ?? 1,
      episodeCount: season.episode_count ?? 0,
      posterPath: season.poster_path ?? null,
    })),
    status: raw.status ?? null,
    tagline: raw.tagline ?? null,
  }
}

export class TmdbError extends Error {}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { signal })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new TmdbError(`TMDB request failed: ${e instanceof Error ? e.message : 'network error'}`)
  }
  if (res.status === 401) throw new TmdbError('TMDB rejected the API key (401). Check VITE_TMDB_API_KEY.')
  if (!res.ok) throw new TmdbError(`TMDB request failed: HTTP ${res.status}`)
  return (await res.json()) as T
}

export async function fetchTrending(apiKey: string, signal?: AbortSignal): Promise<TmdbItem[]> {
  const data = await getJson<{ results: RawTmdbItem[] }>(
    buildTmdbUrl('trending/all/week', apiKey),
    signal,
  )
  return data.results.filter((r) => r.media_type !== 'person').map((r) => mapTmdbItem(r))
}

export async function fetchPopular(apiKey: string, mediaType: MediaType, signal?: AbortSignal): Promise<TmdbItem[]> {
  const data = await getJson<{ results: RawTmdbItem[] }>(
    buildTmdbUrl(`${mediaType}/popular`, apiKey),
    signal,
  )
  return data.results.map((r) => mapTmdbItem(r, mediaType))
}

export async function searchTmdb(apiKey: string, query: string, signal?: AbortSignal): Promise<TmdbItem[]> {
  const data = await getJson<{ results: RawTmdbItem[] }>(
    buildTmdbUrl('search/multi', apiKey, { query, include_adult: 'false' }),
    signal,
  )
  return data.results.filter((r) => r.media_type !== 'person').map((r) => mapTmdbItem(r))
}

export async function fetchDetail(apiKey: string, mediaType: MediaType, id: number, signal?: AbortSignal): Promise<TmdbDetail> {
  const raw = await getJson<RawTmdbItem & {
    genres?: { name: string }[]
    runtime?: number | null
    number_of_seasons?: number | null
    status?: string | null
    tagline?: string | null
  }>(buildTmdbUrl(`${mediaType}/${id}`, apiKey), signal)
  return mapTmdbDetail(raw, mediaType)
}

export async function fetchSeasonDetails(apiKey: string, id: number, seasonNumber: number, signal?: AbortSignal): Promise<TmdbSeasonDetail> {
  const raw = await getJson<{
    name?: string
    season_number?: number
    episodes?: Array<{
      id: number
      name?: string
      overview?: string
      episode_number?: number
      season_number?: number
      air_date?: string
      still_path?: string | null
      runtime?: number | null
    }>
  }>(buildTmdbUrl(`tv/${id}/season/${seasonNumber}`, apiKey), signal)
  return {
    seasonNumber: raw.season_number ?? seasonNumber,
    name: raw.name ?? `Season ${seasonNumber}`,
    episodes: (raw.episodes ?? []).map((episode) => ({
      id: episode.id,
      name: episode.name ?? `Episode ${episode.episode_number ?? 1}`,
      overview: episode.overview ?? '',
      episodeNumber: episode.episode_number ?? 1,
      seasonNumber: episode.season_number ?? seasonNumber,
      airDate: episode.air_date ?? null,
      stillPath: episode.still_path ?? null,
      runtimeMinutes: episode.runtime ?? null,
    })),
  }
}

export async function loadCinemaRows(apiKey: string, signal?: AbortSignal): Promise<TmdbRow[]> {
  const [trending, movies, series] = await Promise.all([
    fetchTrending(apiKey, signal),
    fetchPopular(apiKey, 'movie', signal),
    fetchPopular(apiKey, 'tv', signal),
  ])
  return [
    { key: 'trending', title: 'Trending this week', items: trending },
    { key: 'movies', title: 'Popular movies', items: movies },
    { key: 'series', title: 'Popular series', items: series },
  ]
}
