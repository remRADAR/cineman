/**
 * User-imported M3U playlists (file or URL), persisted in localStorage.
 * Parsing is delegated to the shared M3uPlaylistParser port (m3u.ts).
 */
import { parseM3u } from './m3u'
import type { LiveTvChannel } from './types'

export interface ImportedPlaylist {
  id: string
  name: string
  sourceUrl: string | null
  addedAt: number
  channelCount: number
  channels: LiveTvChannel[]
}

const STORAGE_KEY = 'ipman.playlists.v1'
export const MAX_PLAYLIST_BYTES = 5 * 1024 * 1024
export const MAX_PLAYLIST_CHANNELS = 20000

export class PlaylistImportError extends Error {}

export function validatePlaylistUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new PlaylistImportError('That is not a valid URL.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new PlaylistImportError('Only http:// and https:// playlist URLs are supported.')
  }
  return url
}

/** Parse playlist text; throws PlaylistImportError with a user-facing message. */
export function parsePlaylistText(content: string, playlistId: string, name: string): ImportedPlaylist {
  if (content.length > MAX_PLAYLIST_BYTES) {
    throw new PlaylistImportError('Playlist is too large (limit 5 MB).')
  }
  const trimmed = content.trimStart()
  if (!trimmed.toUpperCase().startsWith('#EXTM3U') && !trimmed.toUpperCase().startsWith('#EXTINF')) {
    throw new PlaylistImportError('This file is not an M3U playlist (missing #EXTM3U header).')
  }
  const channels = parseM3u(content, playlistId)
  if (channels.length === 0) {
    throw new PlaylistImportError('No playable channels were found in this playlist.')
  }
  if (channels.length > MAX_PLAYLIST_CHANNELS) {
    throw new PlaylistImportError(`Playlist has too many channels (limit ${MAX_PLAYLIST_CHANNELS}).`)
  }
  return {
    id: playlistId,
    name,
    sourceUrl: null,
    addedAt: Date.now(),
    channelCount: channels.length,
    channels,
  }
}

export async function fetchPlaylistFromUrl(rawUrl: string, playlistId: string): Promise<ImportedPlaylist> {
  const url = validatePlaylistUrl(rawUrl)
  let res: Response
  try {
    res = await fetch(url.toString(), { cache: 'no-store' })
  } catch (e) {
    throw new PlaylistImportError(
      `Could not fetch the playlist: ${e instanceof Error ? e.message : 'network error'}`,
    )
  }
  if (!res.ok) throw new PlaylistImportError(`Could not fetch the playlist: HTTP ${res.status}`)
  const text = await res.text()
  const playlist = parsePlaylistText(text, playlistId, url.hostname + url.pathname.split('/').pop())
  playlist.sourceUrl = url.toString()
  return playlist
}

export function loadPlaylists(): ImportedPlaylist[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as ImportedPlaylist[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function savePlaylists(playlists: ImportedPlaylist[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(playlists))
  } catch {
    /* storage full or unavailable */
  }
}

export function newPlaylistId(): string {
  return `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}
