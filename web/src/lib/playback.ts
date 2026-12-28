/**
 * Decide whether an HLS stream should be played through hls.js (MSE) or the
 * native <video> pipeline.
 *
 * hls.js must be preferred wherever MSE is available: Chrome/Edge/Firefox
 * report `canPlayType('application/vnd.apple.mpegurl') === 'maybe'` but cannot
 * actually play an .m3u8 through the native pipeline, so gating hls.js on
 * `!canPlayType(...)` left those browsers with a broken native source.
 * Native playback is only the fallback for platforms without MSE (iOS Safari).
 */
export function shouldUseHlsJs(isHls: boolean, hlsJsSupported: boolean): boolean {
  return isHls && hlsJsSupported
}
