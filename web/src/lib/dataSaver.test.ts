import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyDataSaver,
  DATA_SAVER_STORAGE_KEY,
  dataSaverLevelIndex,
  loadDataSaver,
  saveDataSaver,
  type DataSaverController,
} from './dataSaver'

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

describe('dataSaverLevelIndex', () => {
  it('chooses the highest-bitrate rendition at or below 720p', () => {
    expect(dataSaverLevelIndex([
      { height: 1080, bitrate: 5_000_000 },
      { height: 720, bitrate: 2_000_000 },
      { height: 480, bitrate: 1_000_000 },
      { height: 720, bitrate: 1_500_000 },
    ])).toBe(1)
  })

  it('uses the lowest-bitrate rendition when no rendition fits 720p', () => {
    expect(dataSaverLevelIndex([
      { height: 1080, bitrate: 5_000_000 },
      { height: 1440, bitrate: 8_000_000 },
    ])).toBe(0)
  })

  it('returns no level for an empty manifest', () => {
    expect(dataSaverLevelIndex([])).toBe(-1)
  })
})

describe('applyDataSaver', () => {
  it('caps and releases automatic quality selection', () => {
    const controller: DataSaverController = {
      levels: [
        { height: 1080, bitrate: 5_000_000 },
        { height: 720, bitrate: 2_000_000 },
        { height: 480, bitrate: 1_000_000 },
      ],
      autoLevelCapping: -1,
      nextAutoLevel: -1,
    }
    applyDataSaver(controller, true)
    expect(controller.autoLevelCapping).toBe(1)
    expect(controller.nextAutoLevel).toBe(1)
    applyDataSaver(controller, false)
    expect(controller.autoLevelCapping).toBe(-1)
    expect(controller.nextAutoLevel).toBe(-1)
  })
})

describe('data saver preference', () => {
  it('persists the setting', () => {
    expect(loadDataSaver()).toBe(false)
    saveDataSaver(true)
    expect(loadDataSaver()).toBe(true)
    expect(values.get(DATA_SAVER_STORAGE_KEY)).toBe('true')
    saveDataSaver(false)
    expect(loadDataSaver()).toBe(false)
  })
})
