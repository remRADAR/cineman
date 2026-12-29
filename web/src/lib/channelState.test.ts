import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadFavorites, loadHistory, recordHistoryId, toggleFavoriteId } from './channelState'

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

describe('Live TV channel state', () => {
  it('toggles favorites and records bounded recent history', () => {
    expect(toggleFavoriteId('one')).toEqual(['one'])
    expect(toggleFavoriteId('one')).toEqual([])
    for (let index = 0; index < 105; index += 1) recordHistoryId(`channel-${index}`)
    expect(loadHistory()).toHaveLength(100)
    expect(loadHistory()[0]).toBe('channel-104')
    expect(loadFavorites()).toEqual([])
  })
})
