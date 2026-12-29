import { describe, expect, it } from 'vitest'
import {
  mapNativeStreams,
  mapResolvedStreams,
  nativeStreamsEndpoint,
  providerFailureMessage,
  rankProviderStreams,
} from './providerApi'

describe('provider API contract', () => {
  it('builds the Worker native endpoint used by the JVM /v1/streams adapter', () => {
    expect(nativeStreamsEndpoint('https://gateway.example/', 550, 'movie', 1, 1)).toBe(
      'https://gateway.example/v1/native/streams?tmdbId=550&type=movie',
    )
    expect(nativeStreamsEndpoint('https://gateway.example', 1399, 'series', 2, 3)).toBe(
      'https://gateway.example/v1/native/streams?tmdbId=1399&type=tv&season=2&episode=3',
    )
  })

  it('preserves provider metadata without accepting credential-bearing URLs', () => {
    const result = mapNativeStreams({
      groups: [{
        providerId: 'cinemaos-example',
        streams: [{
          title: 'Example',
          url: 'https://media.example/video.m3u8',
          quality: '1080p',
          headers: { Referer: 'https://provider.example/' },
          subtitles: [{ url: 'https://media.example/subtitles.vtt', language: 'en' }],
          clearKeys: 'kid:key',
        }],
      }],
    })
    expect(result.streams[0]).toMatchObject({
      provider: 'example',
      quality: '1080p',
      headers: { Referer: 'https://provider.example/' },
      clearKeys: 'kid:key',
    })
    expect(result.streams[0].subtitles).toHaveLength(1)
    expect(mapResolvedStreams([{ provider: 'addon', url: 'https://user:pass@example.com/video' }])).toEqual([])
  })

  it('ranks unsupported sources after playable alternatives while preserving provider priority', () => {
    const ranked = rankProviderStreams([
      { provider: 'first', url: 'https://media.example/first', clearKeys: 'kid:key' },
      { provider: 'second', url: 'https://media.example/second', quality: '720p' },
      { provider: 'second', url: 'https://media.example/third', quality: '1080p' },
    ])
    expect(ranked.map((stream) => stream.url)).toEqual([
      'https://media.example/third',
      'https://media.example/second',
      'https://media.example/first',
    ])
  })

  it('classifies authentication, missing, unavailable and invalid responses', () => {
    expect(providerFailureMessage(new Error('HTTP 401'))).toMatch(/authentication/)
    expect(providerFailureMessage(new Error('HTTP 404'))).toMatch(/No streams/)
    expect(providerFailureMessage(new Error('HTTP 503'))).toMatch(/temporarily unavailable/)
    expect(providerFailureMessage(new Error('invalid JSON'))).toMatch(/invalid response/)
  })
})
