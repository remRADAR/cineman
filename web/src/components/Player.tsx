import { useEffect, useRef, type RefObject } from 'react'
import Hls from 'hls.js'
import { shouldUseHlsJs } from '../lib/playback'
import { applyDataSaver } from '../lib/dataSaver'
import type { PlaybackErrorInput } from '../lib/playbackRecovery'
import type { StreamFormat } from '../lib/types'

interface PlayerProps {
  url: string
  format: StreamFormat
  onFirstFrame: () => void
  onBufferingStart: () => void
  onBufferingEnd: () => void
  onProgress: (positionMs: number) => void
  onError: (error: PlaybackErrorInput) => void
  videoRef?: RefObject<HTMLVideoElement>
  dataSaver?: boolean
}

/**
 * Browser player: native <video> where HLS is supported (Safari/iOS),
 * HLS.js (MSE) elsewhere. Autoplay is attempted muted first because browsers
 * block unmuted autoplay without a user gesture.
 */
export function Player({
  url,
  format,
  onFirstFrame,
  onBufferingStart,
  onBufferingEnd,
  onProgress,
  onError,
  videoRef: suppliedVideoRef,
  dataSaver = false,
}: PlayerProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const videoRef = suppliedVideoRef ?? localVideoRef
  const hlsRef = useRef<Hls | null>(null)
  const dataSaverRef = useRef(dataSaver)

  useEffect(() => {
    dataSaverRef.current = dataSaver
    if (hlsRef.current) applyDataSaver(hlsRef.current, dataSaver)
  }, [dataSaver])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let hls: Hls | null = null
    let firstFrame = false

    const handlePlaying = () => {
      if (!firstFrame) {
        firstFrame = true
        onFirstFrame()
      }
      onBufferingEnd()
    }
    const handleWaiting = () => onBufferingStart()
    const handleTime = () => onProgress(video.currentTime * 1000)
    const handleError = () =>
      onError({
        message: video.error?.message ?? 'Playback error',
        mediaErrorCode: video.error?.code ?? null,
      })

    video.addEventListener('playing', handlePlaying)
    video.addEventListener('waiting', handleWaiting)
    video.addEventListener('timeupdate', handleTime)
    video.addEventListener('error', handleError)

    const isHls = format === 'hls' || /\.m3u8(\?|$)/i.test(url)
    if (shouldUseHlsJs(isHls, Hls.isSupported())) {
      const player = new Hls({ lowLatencyMode: true, enableWorker: true, backBufferLength: 30 })
      hls = player
      hlsRef.current = player
      const applyQuality = () => {
        if (dataSaverRef.current) applyDataSaver(player, true)
      }
      player.on(Hls.Events.MANIFEST_PARSED, applyQuality)
      player.on(Hls.Events.LEVELS_UPDATED, applyQuality)
      player.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return
        const status = (data.response as { code?: number } | undefined)?.code ?? null
        onError({
          message: `HLS ${data.type}: ${data.details}`,
          hlsDetails: data.details,
          httpStatus: status,
        })
      })
      applyQuality()
      player.loadSource(url)
      player.attachMedia(video)
    } else {
      video.src = url
    }

    video.muted = true
    video.play().catch(() => {
      /* autoplay blocked — the UI shows a play button */
    })

    // Startup timeout: a source that never produces a frame is a failure even
    // when the HTTP request succeeded.
    const startupTimer = setTimeout(() => {
      if (!firstFrame) onError({ message: 'Stream did not start in time', timedOut: true })
    }, 15000)

    return () => {
      clearTimeout(startupTimer)
      video.removeEventListener('playing', handlePlaying)
      video.removeEventListener('waiting', handleWaiting)
      video.removeEventListener('timeupdate', handleTime)
      video.removeEventListener('error', handleError)
      if (hlsRef.current === hls) hlsRef.current = null
      hls?.destroy()
      video.removeAttribute('src')
      video.load()
    }
  }, [url, format, onFirstFrame, onBufferingStart, onBufferingEnd, onProgress, onError, videoRef])

  return <video ref={videoRef} className="player" playsInline />
}
