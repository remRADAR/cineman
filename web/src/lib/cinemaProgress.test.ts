import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listCinemaProgress, loadCinemaProgress, saveCinemaProgress } from './cinemaProgress'

const values = new Map<string, string>()

beforeEach(() => {
  values.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  })
})

afterEach(() => vi.unstubAllGlobals())

describe('Cinema resume progress', () => {
  it('persists and lists the latest playback positions', () => {
    saveCinemaProgress('tmdb:1:movie:1:1', {
      contentId: 'tmdb:1', mediaType: 'movie', season: 1, episode: 1,
      positionMs: 1000, durationMs: 10000, updatedAt: 1,
    })
    saveCinemaProgress('tmdb:2:series:1:2', {
      contentId: 'tmdb:2', mediaType: 'series', season: 1, episode: 2,
      positionMs: 2000, durationMs: 20000, updatedAt: 2,
    })
    expect(loadCinemaProgress('tmdb:1:movie:1:1')?.positionMs).toBe(1000)
    expect(listCinemaProgress().map((entry) => entry.contentId)).toEqual(['tmdb:2', 'tmdb:1'])
  })
})
