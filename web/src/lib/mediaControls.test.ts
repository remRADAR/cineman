import { describe, expect, it, vi } from 'vitest'
import {
  toggleFullscreen,
  togglePictureInPicture,
  type MediaControlsContainer,
  type MediaControlsDocument,
  type MediaControlsVideo,
} from './mediaControls'

describe('toggleFullscreen', () => {
  it('uses standard fullscreen enter and exit', async () => {
    const requestFullscreen = vi.fn(async () => {})
    const exitFullscreen = vi.fn(async () => {})
    const doc: MediaControlsDocument = { fullscreenElement: null, exitFullscreen }
    const container: MediaControlsContainer = { requestFullscreen }
    const video: MediaControlsVideo = {}

    expect(await toggleFullscreen(video, container, doc)).toBe(true)
    expect(requestFullscreen).toHaveBeenCalledOnce()
    doc.fullscreenElement = {}
    expect(await toggleFullscreen(video, container, doc)).toBe(true)
    expect(exitFullscreen).toHaveBeenCalledOnce()
  })

  it('falls back to WebKit video fullscreen when standard APIs are unavailable', async () => {
    const webkitEnterFullscreen = vi.fn()
    const video: MediaControlsVideo = { webkitEnterFullscreen }
    expect(await toggleFullscreen(video, {}, {})).toBe(true)
    expect(webkitEnterFullscreen).toHaveBeenCalledOnce()
  })

  it('supports the older WebKit fullscreen spelling', async () => {
    const webkitEnterFullScreen = vi.fn()
    expect(await toggleFullscreen({ webkitEnterFullScreen }, {}, {})).toBe(true)
    expect(webkitEnterFullScreen).toHaveBeenCalledOnce()
  })

  it('tries WebKit container fullscreen after a rejected standard request', async () => {
    const webkitRequestFullscreen = vi.fn()
    const container: MediaControlsContainer = {
      requestFullscreen: vi.fn(async () => { throw new Error('unsupported') }),
      webkitRequestFullscreen,
    }
    expect(await toggleFullscreen({}, container, {})).toBe(true)
    expect(webkitRequestFullscreen).toHaveBeenCalledOnce()
  })

  it('returns false when fullscreen is unsupported', async () => {
    expect(await toggleFullscreen({}, {}, {})).toBe(false)
  })
})

describe('togglePictureInPicture', () => {
  it('uses standard picture-in-picture enter and exit', async () => {
    const requestPictureInPicture = vi.fn(async () => {})
    const exitPictureInPicture = vi.fn(async () => {})
    const doc: MediaControlsDocument = {
      pictureInPictureEnabled: true,
      pictureInPictureElement: null,
      exitPictureInPicture,
    }
    const video: MediaControlsVideo = { requestPictureInPicture }

    expect(await togglePictureInPicture(video, doc)).toBe(true)
    expect(requestPictureInPicture).toHaveBeenCalledOnce()
    doc.pictureInPictureElement = {}
    expect(await togglePictureInPicture(video, doc)).toBe(true)
    expect(exitPictureInPicture).toHaveBeenCalledOnce()
  })

  it('toggles WebKit presentation mode in both directions', async () => {
    const webkitSetPresentationMode = vi.fn()
    const video: MediaControlsVideo = {
      webkitSetPresentationMode,
      webkitPresentationMode: 'inline',
    }
    expect(await togglePictureInPicture(video, {})).toBe(true)
    expect(webkitSetPresentationMode).toHaveBeenLastCalledWith('picture-in-picture')
    video.webkitPresentationMode = 'picture-in-picture'
    expect(await togglePictureInPicture(video, {})).toBe(true)
    expect(webkitSetPresentationMode).toHaveBeenLastCalledWith('inline')
  })

  it('falls back to WebKit PiP after a rejected standard request', async () => {
    const webkitSetPresentationMode = vi.fn()
    const video: MediaControlsVideo = {
      requestPictureInPicture: vi.fn(async () => { throw new Error('unsupported') }),
      webkitSetPresentationMode,
    }
    expect(await togglePictureInPicture(video, { pictureInPictureEnabled: true })).toBe(true)
    expect(webkitSetPresentationMode).toHaveBeenCalledWith('picture-in-picture')
  })

  it('returns false when PiP is unsupported', async () => {
    expect(await togglePictureInPicture({}, {})).toBe(false)
  })
})
