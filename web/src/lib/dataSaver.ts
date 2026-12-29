export const DATA_SAVER_STORAGE_KEY = 'ipman.data-saver.v1'
export const DATA_SAVER_MAX_HEIGHT = 720

export interface DataSaverLevel {
  height: number
  bitrate: number
}

export interface DataSaverController {
  levels: DataSaverLevel[]
  autoLevelCapping: number
  nextAutoLevel: number
}

export function loadDataSaver(): boolean {
  try {
    return localStorage.getItem(DATA_SAVER_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function saveDataSaver(enabled: boolean): void {
  try {
    localStorage.setItem(DATA_SAVER_STORAGE_KEY, String(enabled))
  } catch {
    return
  }
}

export function dataSaverLevelIndex(levels: DataSaverLevel[]): number {
  if (levels.length === 0) return -1
  const indexed = levels.map((level, index) => ({ level, index }))
  const eligible = indexed.filter(({ level }) => level.height > 0 && level.height <= DATA_SAVER_MAX_HEIGHT)
  const candidates = eligible.length > 0 ? eligible : indexed
  return candidates.reduce((best, current) => {
    if (eligible.length > 0) return current.level.bitrate > best.level.bitrate ? current : best
    return current.level.bitrate < best.level.bitrate ? current : best
  }).index
}

export function applyDataSaver(controller: DataSaverController, enabled: boolean): void {
  if (!enabled) {
    controller.autoLevelCapping = -1
    controller.nextAutoLevel = -1
    return
  }
  const index = dataSaverLevelIndex(controller.levels)
  if (index < 0) return
  controller.autoLevelCapping = index
  controller.nextAutoLevel = index
}
