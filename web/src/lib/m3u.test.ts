import { describe, expect, it } from 'vitest'
import { cleanNameAndQuality, parseM3u } from './m3u'

// Conformance vectors ported from M3uPlaylistParserTest.kt (commonTest).
describe('M3uPlaylistParser port', () => {
  it('parses channel metadata and stream url', () => {
    const playlist = `#EXTM3U
#EXTINF:-1 tvg-id="bbc.world.uk" tvg-name="BBC World" tvg-logo="https://cdn.example/bbc.png" group-title="News",BBC World [1080p]
https://stream.example/bbc/index.m3u8`
    const channel = parseM3u(playlist, 'playlist-test')[0]
    expect(channel.id.startsWith('playlist-test-bbcworlduk-')).toBe(true)
    expect(channel.name).toBe('BBC World')
    expect(channel.group).toBe('News')
    expect(channel.logoUrl).toBe('https://cdn.example/bbc.png')
    expect(channel.country).toBe('United Kingdom')
    expect(channel.countryCode).toBe('UK')
    expect(channel.playlistId).toBe('playlist-test')
    expect(channel.language).toBe('English')
    expect(channel.quality).toBe('1080P')
    expect(channel.streamUrl).toBe('https://stream.example/bbc/index.m3u8')
  })

  it('preserves commas and per-channel request headers', () => {
    const playlist = `#EXTM3U
#EXTINF:-1 tvg-id="news.one" group-title="News",News, World Network
#EXTVLCOPT:http-user-agent=RADAR Player/1.0
#EXTVLCOPT:http-referrer=https://provider.example/watch
https://stream.example/news.m3u8`
    const channel = parseM3u(playlist)[0]
    expect(channel.name).toBe('News, World Network')
    expect(channel.sourceHeaders['User-Agent']).toBe('RADAR Player/1.0')
    expect(channel.sourceHeaders['Referer']).toBe('https://provider.example/watch')
  })

  it('keeps independent channel ownership per playlist', () => {
    const playlist = `#EXTM3U
#EXTINF:-1 tvg-id="bbc.world.uk" group-title="News",BBC World
https://stream.example/bbc/index.m3u8`
    const first = parseM3u(playlist, 'playlist-one')[0]
    const second = parseM3u(playlist, 'playlist-two')[0]
    expect(first.id).not.toBe(second.id)
    expect(first.playlistId).toBe('playlist-one')
    expect(second.playlistId).toBe('playlist-two')
    expect(first.streamUrl).toBe(second.streamUrl)
  })

  it('infers country and language from tvg id', () => {
    const playlist = `#EXTM3U
#EXTINF:-1 tvg-id="channel.pk@SD",Geo News
https://stream.example/geo.m3u8`
    const channel = parseM3u(playlist)[0]
    expect(channel.country).toBe('Pakistan')
    expect(channel.language).toBe('Urdu')
  })

  it('ignores comments and unsupported stream protocols', () => {
    const playlist = `#EXTM3U
#EXTINF:-1 group-title="News",Unsupported
udp://239.0.0.1:1234
#EXTINF:-1 group-title="News",Valid
https://stream.example/live.m3u8`
    const channels = parseM3u(playlist)
    expect(channels).toHaveLength(1)
    expect(channels[0].name).toBe('Valid')
  })

  it('cleans quality tags and blocked labels', () => {
    const [name, quality] = cleanNameAndQuality('Example TV (4K) [not 24/7]')
    expect(name).toBe('Example TV')
    expect(quality).toBe('4K')
    expect(parseM3u('#EXTM3U')).toHaveLength(0)
  })
})
