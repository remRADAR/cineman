import { useCallback, useEffect, useState } from 'react'

export type AppTab = 'cinema' | 'livetv'

export interface AppRoute {
  tab: AppTab
  /** Live TV channel id when the URL points at a specific channel. */
  channelId?: string
  /** Cinema title when the URL points at a specific title. */
  mediaType?: 'movie' | 'tv'
  titleId?: number
}

const DEFAULT_ROUTE: AppRoute = { tab: 'livetv' }

/** Parse a location pathname (+ search) into an AppRoute. Unknown paths fall back to Live TV. */
export function parseRoute(pathname: string, search = ''): AppRoute {
  const path = pathname.replace(/\/+$/, '') || '/'
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)

  if (parts[0] === 'cinema') {
    if (parts[1] === 'title' && (parts[2] === 'movie' || parts[2] === 'tv') && parts[3]) {
      const id = Number(parts[3])
      if (Number.isFinite(id) && id > 0) {
        return { tab: 'cinema', mediaType: parts[2], titleId: id }
      }
    }
    return { tab: 'cinema' }
  }

  if (parts[0] === 'livetv') {
    if (parts[1] === 'channel' && parts[2]) {
      return { tab: 'livetv', channelId: parts[2] }
    }
    return { tab: 'livetv' }
  }

  // Legacy/unknown path: allow ?channel= and ?title= query fallbacks.
  const params = new URLSearchParams(search)
  const channel = params.get('channel')
  if (channel) return { tab: 'livetv', channelId: channel }
  const title = params.get('title')
  if (title) {
    const [type, id] = title.split(':')
    const n = Number(id)
    if ((type === 'movie' || type === 'tv') && Number.isFinite(n) && n > 0) {
      return { tab: 'cinema', mediaType: type, titleId: n }
    }
  }
  return DEFAULT_ROUTE
}

/** Build the canonical URL path for a route. */
export function buildPath(route: AppRoute): string {
  if (route.tab === 'cinema') {
    if (route.mediaType && route.titleId) {
      return `/cinema/title/${route.mediaType}/${route.titleId}`
    }
    return '/cinema'
  }
  if (route.channelId) return `/livetv/channel/${encodeURIComponent(route.channelId)}`
  return '/livetv'
}

export interface RouterApi {
  route: AppRoute
  navigate: (next: AppRoute, options?: { replace?: boolean }) => void
}

/** Minimal history-API router: pushState on navigate, popstate on back/forward. */
export function useAppRouter(): RouterApi {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window === 'undefined' ? DEFAULT_ROUTE : parseRoute(window.location.pathname, window.location.search),
  )

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname, window.location.search))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback((next: AppRoute, options?: { replace?: boolean }) => {
    const path = buildPath(next)
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      if (options?.replace) window.history.replaceState(null, '', path)
      else window.history.pushState(null, '', path)
    }
    setRoute(next)
  }, [])

  return { route, navigate }
}
