const FAVORITES_KEY = 'ipman.favorites.v1'
const HISTORY_KEY = 'ipman.history.v1'
const MAX_HISTORY = 100

function readIds(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function loadFavorites(): string[] {
  return readIds(FAVORITES_KEY)
}

export function toggleFavoriteId(id: string): string[] {
  const current = loadFavorites()
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(next))
  return next
}

export function loadHistory(): string[] {
  return readIds(HISTORY_KEY)
}

export function recordHistoryId(id: string): string[] {
  const next = [id, ...loadHistory().filter((item) => item !== id)].slice(0, MAX_HISTORY)
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  return next
}
