import { describe, expect, it } from 'vitest'
import { parsePlaylistText, PlaylistImportError, validatePlaylistUrl } from './playlists'

const M3U = `#EXTM3U
#EXTINF:-1 tvg-id="news.us" group-title="News",News One
https://example.com/news.m3u8
#EXTINF:-1 group-title="Sports",Sports Two
https://example.com/sports.m3u8
`

describe('playlist import', () => {
  it('parses a valid M3U into channels', () => {
    const p = parsePlaylistText(M3U, 'pl-1', 'test.m3u')
    expect(p.channelCount).toBe(2)
    expect(p.channels[0].name).toBe('News One')
    expect(p.channels[0].group).toBe('News')
    expect(p.channels[0].playlistId).toBe('pl-1')
  })

  it('rejects content without an M3U header', () => {
    expect(() => parsePlaylistText('hello world', 'pl-1', 'x')).toThrow(PlaylistImportError)
    expect(() => parsePlaylistText('hello world', 'pl-1', 'x')).toThrow(/not an M3U playlist/)
  })

  it('rejects a playlist with no playable channels', () => {
    expect(() => parsePlaylistText('#EXTM3U\n#EXTINF:-1,Empty\n', 'pl-1', 'x')).toThrow(/No playable channels/)
  })

  it('rejects oversized playlists', () => {
    const big = '#EXTM3U\n' + 'x'.repeat(5 * 1024 * 1024 + 1)
    expect(() => parsePlaylistText(big, 'pl-1', 'x')).toThrow(/too large/)
  })

  it('validates playlist URLs', () => {
    expect(validatePlaylistUrl('https://example.com/a.m3u').hostname).toBe('example.com')
    expect(() => validatePlaylistUrl('not a url')).toThrow(/not a valid URL/)
    expect(() => validatePlaylistUrl('file:///etc/passwd')).toThrow(/Only http/)
    expect(() => validatePlaylistUrl('javascript:alert(1)')).toThrow(/Only http/)
  })
})
