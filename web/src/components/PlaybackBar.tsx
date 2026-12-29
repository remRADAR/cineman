import { useCallback, useEffect, useState, type RefObject } from 'react'

type PlaybackBarProps = {
  videoRef: RefObject<HTMLVideoElement>
  label?: string
  className?: string
  sourceKey?: string
  onRetry?: () => void
  onSkipIntro?: () => void
}

type AudioTrackLike = { id: number; label: string; language: string; enabled: boolean }

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0:00'
  const seconds = Math.floor(value % 60).toString().padStart(2, '0')
  const minutes = Math.floor(value / 60) % 60
  const hours = Math.floor(value / 3600)
  return hours > 0 ? `${hours}:${minutes.toString().padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

export function PlaybackBar({ videoRef, label = 'Playback options', className = '', sourceKey, onRetry, onSkipIntro }: PlaybackBarProps) {
  const [muted, setMuted] = useState(true)
  const [volume, setVolume] = useState(1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [fit, setFit] = useState<'contain' | 'cover' | 'fill'>('contain')
  const [speed, setSpeed] = useState('1')
  const [notice, setNotice] = useState('')
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffering, setBuffering] = useState(false)
  const [trackRevision, setTrackRevision] = useState(0)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const sync = () => {
      setMuted(video.muted)
      setVolume(video.volume)
      setIsPlaying(!video.paused)
      setCurrentTime(video.currentTime)
      setDuration(Number.isFinite(video.duration) ? video.duration : 0)
      setTrackRevision((revision) => revision + 1)
    }
    const onPlay = () => { setIsPlaying(true); setBuffering(false) }
    const onPause = () => setIsPlaying(false)
    const onVolume = () => { setMuted(video.muted); setVolume(video.volume) }
    const onTime = () => setCurrentTime(video.currentTime)
    const onDuration = () => setDuration(Number.isFinite(video.duration) ? video.duration : 0)
    const onWaiting = () => setBuffering(true)
    const onCanPlay = () => { setBuffering(false); sync() }
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('volumechange', onVolume)
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('durationchange', onDuration)
    video.addEventListener('loadedmetadata', sync)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('playing', onCanPlay)
    video.addEventListener('canplay', onCanPlay)
    video.addEventListener('emptied', sync)
    sync()
    return () => {
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('volumechange', onVolume)
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('durationchange', onDuration)
      video.removeEventListener('loadedmetadata', sync)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('playing', onCanPlay)
      video.removeEventListener('canplay', onCanPlay)
      video.removeEventListener('emptied', sync)
    }
  }, [videoRef, sourceKey])

  const updateVideo = useCallback((change: (video: HTMLVideoElement) => void) => {
    const video = videoRef.current
    if (!video) {
      setNotice('Start a stream to use playback controls.')
      return
    }
    change(video)
  }, [videoRef])

  const togglePlayback = () => updateVideo((video) => {
    if (video.paused) void video.play().catch(() => setNotice('Playback could not be started.'))
    else video.pause()
  })

  const toggleMute = () => updateVideo((video) => {
    const next = !video.muted
    video.muted = next
    setMuted(next)
  })

  const changeVolume = (value: number) => updateVideo((video) => {
    video.volume = value
    video.muted = value === 0
    setVolume(value)
    setMuted(video.muted)
  })

  const seek = (value: number) => updateVideo((video) => {
    if (!Number.isFinite(video.duration)) return
    video.currentTime = Math.max(0, Math.min(value, video.duration))
    setCurrentTime(video.currentTime)
  })

  const pictureInPicture = async () => {
    const video = videoRef.current
    if (!video) return setNotice('Start a stream before opening PiP.')
    try {
      const pipVideo = video as HTMLVideoElement & { webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture') => void; webkitPresentationMode?: string }
      if (document.pictureInPictureEnabled && video.requestPictureInPicture) {
        if (document.pictureInPictureElement) await document.exitPictureInPicture()
        else await video.requestPictureInPicture()
      } else if (pipVideo.webkitSetPresentationMode) {
        pipVideo.webkitSetPresentationMode(pipVideo.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture')
      } else {
        setNotice('Picture-in-Picture is not supported by this browser or TV.')
      }
    } catch {
      setNotice('The device declined Picture-in-Picture for this stream.')
    }
  }

  const fullscreen = async () => {
    const target = videoRef.current?.parentElement
    if (!target) return setNotice('Start a stream before opening fullscreen.')
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await target.requestFullscreen()
    } catch {
      setNotice('Fullscreen is not available on this device.')
    }
  }

  const applySpeed = (value: string) => updateVideo((video) => {
    video.playbackRate = Number(value)
    setSpeed(value)
  })

  const video = videoRef.current
  const subtitleTracks = Array.from(video?.textTracks ?? [])
  const audioTracks = (video as (HTMLVideoElement & { audioTracks?: AudioTrackLike[] }) | null)?.audioTracks ?? []
  const cycleSubtitles = () => updateVideo((target) => {
    const tracks = Array.from(target.textTracks)
    const active = tracks.findIndex((track) => track.mode === 'showing')
    const next = active + 1
    tracks.forEach((track, index) => { track.mode = index === next ? 'showing' : 'disabled' })
    if (tracks.length === 0) setNotice('No subtitle tracks are available for this stream.')
    else if (next >= tracks.length) setNotice('Subtitles turned off.')
    else setNotice(`Subtitle track ${next + 1} selected.`)
  })

  return (
    <div
      className={`ipman-playbar ${className}`}
      aria-label={label}
      data-track-revision={trackRevision}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === ' ' || event.key.toLowerCase() === 'k') { event.preventDefault(); togglePlayback() }
        if (event.key === 'ArrowLeft') { event.preventDefault(); seek(currentTime - 10) }
        if (event.key === 'ArrowRight') { event.preventDefault(); seek(currentTime + 10) }
        if (event.key.toLowerCase() === 'm') toggleMute()
        if (event.key.toLowerCase() === 'f') void fullscreen()
      }}
    >
      <div className="ipman-playbar__main">
        <button type="button" onClick={togglePlayback} aria-label="Play or pause">{isPlaying ? 'Pause' : 'Play'}</button>
        <button type="button" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? 'Unmute' : 'Mute'}</button>
        <label className="ipman-playbar__volume" aria-label="Volume">
          <span>VOL</span>
          <input type="range" min="0" max="1" step="0.05" value={volume} onChange={(event) => changeVolume(Number(event.target.value))} />
        </label>
        <button type="button" onClick={() => void pictureInPicture()} aria-label="Picture in Picture">PiP</button>
        <button type="button" onClick={() => void fullscreen()} aria-label="Toggle fullscreen">Fullscreen</button>
        {onRetry && <button type="button" onClick={onRetry}>Retry</button>}
        {onSkipIntro && <button type="button" onClick={onSkipIntro}>Skip intro</button>}
      </div>
      <details className="ipman-playbar__settings">
        <summary>Advanced</summary>
        <div className="ipman-playbar__panel">
          <div className="ipman-playbar__timeline">
            <span>{formatTime(currentTime)}</span>
            <input
              aria-label="Seek"
              type="range"
              min="0"
              max={duration || 0}
              step="0.1"
              value={Math.min(currentTime, duration || 0)}
              disabled={!duration}
              onChange={(event) => seek(Number(event.target.value))}
            />
            <span>{formatTime(duration)}</span>
            {buffering && <span role="status">Buffering…</span>}
          </div>
          <label>Screen fit
            <select value={fit} onChange={(event) => {
              const next = event.target.value as typeof fit
              setFit(next)
              if (videoRef.current) videoRef.current.style.objectFit = next
            }}>
              <option value="contain">Fit</option>
              <option value="cover">Fill screen</option>
              <option value="fill">Stretch</option>
            </select>
          </label>
          <label>Playback speed
            <select value={speed} onChange={(event) => applySpeed(event.target.value)}>
              <option value="0.5">0.5×</option>
              <option value="0.75">0.75×</option>
              <option value="1">1×</option>
              <option value="1.25">1.25×</option>
              <option value="1.5">1.5×</option>
              <option value="2">2×</option>
            </select>
          </label>
          <button type="button" onClick={() => seek(currentTime - 10)}>Back 10s</button>
          <button type="button" onClick={() => seek(currentTime + 10)}>Forward 10s</button>
          <button type="button" onClick={cycleSubtitles}>Cycle subtitles</button>
          {subtitleTracks.length > 0 && (
            <label>Subtitles
              <select onChange={(event) => {
                const index = Number(event.target.value)
                subtitleTracks.forEach((track, trackIndex) => { track.mode = trackIndex === index ? 'showing' : 'disabled' })
              }}>
                <option value="-1">Off</option>
                {subtitleTracks.map((track, index) => <option key={`${track.label}-${index}`} value={index}>{track.label || `Subtitle ${index + 1}`}</option>)}
              </select>
            </label>
          )}
          {audioTracks.length > 0 && (
            <label>Audio
              <select onChange={(event) => {
                const index = Number(event.target.value)
                audioTracks.forEach((track, trackIndex) => { track.enabled = trackIndex === index })
                setTrackRevision((revision) => revision + 1)
              }}>
                {audioTracks.map((track, index) => <option key={`${track.id}-${index}`} value={index} selected={track.enabled}>{track.label || track.language || `Audio ${index + 1}`}</option>)}
              </select>
            </label>
          )}
        </div>
      </details>
      {notice && <span className="ipman-playbar__notice" role="status">{notice}</span>}
    </div>
  )
}
