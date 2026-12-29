import { describe, expect, it } from 'vitest'
import { buildPath, parseRoute } from './router'

describe('router', () => {
  it('parses the two tabs', () => {
    expect(parseRoute('/cinema')).toEqual({ tab: 'cinema' })
    expect(parseRoute('/livetv')).toEqual({ tab: 'livetv' })
    expect(parseRoute('/')).toEqual({ tab: 'livetv' })
  })

  it('parses a Live TV channel deep link', () => {
    expect(parseRoute('/livetv/channel/bbc-news')).toEqual({ tab: 'livetv', channelId: 'bbc-news' })
    expect(parseRoute('/livetv/channel/bbc%20news')).toEqual({ tab: 'livetv', channelId: 'bbc news' })
  })

  it('parses a Cinema title deep link', () => {
    expect(parseRoute('/cinema/title/movie/550')).toEqual({ tab: 'cinema', mediaType: 'movie', titleId: 550 })
    expect(parseRoute('/cinema/title/tv/1399')).toEqual({ tab: 'cinema', mediaType: 'tv', titleId: 1399 })
  })

  it('ignores malformed title ids and falls back to the tab', () => {
    expect(parseRoute('/cinema/title/movie/abc')).toEqual({ tab: 'cinema' })
    expect(parseRoute('/cinema/title/other/550')).toEqual({ tab: 'cinema' })
  })

  it('supports query fallbacks on unknown paths', () => {
    expect(parseRoute('/', '?channel=cnn')).toEqual({ tab: 'livetv', channelId: 'cnn' })
    expect(parseRoute('/', '?title=movie:550')).toEqual({ tab: 'cinema', mediaType: 'movie', titleId: 550 })
  })

  it('builds canonical paths', () => {
    expect(buildPath({ tab: 'cinema' })).toBe('/cinema')
    expect(buildPath({ tab: 'cinema', mediaType: 'movie', titleId: 550 })).toBe('/cinema/title/movie/550')
    expect(buildPath({ tab: 'livetv' })).toBe('/livetv')
    expect(buildPath({ tab: 'livetv', channelId: 'bbc news' })).toBe('/livetv/channel/bbc%20news')
  })

  it('round-trips', () => {
    const routes = [
      { tab: 'cinema' as const },
      { tab: 'cinema' as const, mediaType: 'tv' as const, titleId: 1399 },
      { tab: 'livetv' as const },
      { tab: 'livetv' as const, channelId: 'bbc-news' },
    ]
    for (const r of routes) expect(parseRoute(buildPath(r))).toEqual(r)
  })
})
