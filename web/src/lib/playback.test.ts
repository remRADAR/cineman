import { describe, expect, it } from 'vitest'
import { shouldUseHlsJs } from './playback'

describe('shouldUseHlsJs', () => {
  it('uses hls.js for HLS when MSE is available, even if the browser claims native support', () => {
    // Chrome reports canPlayType('application/vnd.apple.mpegurl') === 'maybe'
    // but cannot play .m3u8 natively; hls.js must still be used.
    expect(shouldUseHlsJs(true, true)).toBe(true)
  })

  it('falls back to native playback when hls.js is not supported (iOS Safari)', () => {
    expect(shouldUseHlsJs(true, false)).toBe(false)
  })

  it('never uses hls.js for non-HLS streams', () => {
    expect(shouldUseHlsJs(false, true)).toBe(false)
  })
})
