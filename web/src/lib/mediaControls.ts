export interface MediaControlsDocument {
  fullscreenElement?: unknown
  exitFullscreen?: () => Promise<unknown>
  webkitFullscreenElement?: unknown
  webkitExitFullscreen?: () => Promise<unknown>
  pictureInPictureEnabled?: boolean
  pictureInPictureElement?: unknown
  exitPictureInPicture?: () => Promise<unknown>
}

export interface MediaControlsVideo {
  requestPictureInPicture?: () => Promise<unknown>
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void
  webkitPresentationMode?: string
  webkitEnterFullscreen?: () => void
  webkitEnterFullScreen?: () => void
}

export interface MediaControlsContainer extends MediaControlsVideo {
  requestFullscreen?: () => Promise<unknown>
  webkitRequestFullscreen?: () => Promise<unknown> | void
  webkitRequestFullScreen?: () => Promise<unknown> | void
}

async function attempt(action: (() => unknown) | undefined): Promise<boolean> {
  if (!action) return false
  try {
    await action()
    return true
  } catch {
    return false
  }
}

export async function togglePictureInPicture(
  video: MediaControlsVideo,
  doc: MediaControlsDocument = document,
): Promise<boolean> {
  if (doc.pictureInPictureElement && doc.exitPictureInPicture) {
    await doc.exitPictureInPicture()
    return true
  }
  const request = video.requestPictureInPicture
  if (doc.pictureInPictureEnabled && request && await attempt(() => request.call(video))) return true
  const setPresentationMode = video.webkitSetPresentationMode
  if (setPresentationMode) {
    const mode = video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture'
    return attempt(() => setPresentationMode.call(video, mode))
  }
  return false
}

export async function toggleFullscreen(
  video: MediaControlsVideo,
  container: MediaControlsContainer,
  doc: MediaControlsDocument = document,
): Promise<boolean> {
  if (doc.fullscreenElement && doc.exitFullscreen) {
    await doc.exitFullscreen()
    return true
  }
  if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
    await doc.webkitExitFullscreen()
    return true
  }
  const requestFullscreen = container.requestFullscreen
  if (requestFullscreen && await attempt(() => requestFullscreen.call(container))) return true
  const webkitRequestFullscreen = container.webkitRequestFullscreen
  if (webkitRequestFullscreen && await attempt(() => webkitRequestFullscreen.call(container))) return true
  const webkitRequestFullScreen = container.webkitRequestFullScreen
  if (webkitRequestFullScreen && await attempt(() => webkitRequestFullScreen.call(container))) return true
  const enterFullscreen = video.webkitEnterFullscreen
  if (enterFullscreen && await attempt(() => enterFullscreen.call(video))) return true
  const enterFullScreen = video.webkitEnterFullScreen
  if (enterFullScreen && await attempt(() => enterFullScreen.call(video))) return true
  const setPresentationMode = video.webkitSetPresentationMode
  if (setPresentationMode) {
    const mode = video.webkitPresentationMode === 'fullscreen' ? 'inline' : 'fullscreen'
    return attempt(() => setPresentationMode.call(video, mode))
  }
  return false
}
