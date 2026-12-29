export interface CinemaProgressEntry {
  contentId: string
  mediaType: 'movie' | 'series'
  season: number
  episode: number
  positionMs: number
  durationMs: number | null
  updatedAt: number
}

const STORAGE_KEY = 'ipman.cinema.progress.v1'

function readAll(): Record<string, CinemaProgressEntry> {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, CinemaProgressEntry> : {}
  } catch {
    return {}
  }
}

export function loadCinemaProgress(key: string): CinemaProgressEntry | null {
  return readAll()[key] ?? null
}

export function saveCinemaProgress(key: string, entry: CinemaProgressEntry): void {
  const all = readAll()
  all[key] = entry
  const entries = Object.entries(all)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, 100)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
}

export function listCinemaProgress(): CinemaProgressEntry[] {
  return Object.values(readAll()).sort((a, b) => b.updatedAt - a.updatedAt)
}
