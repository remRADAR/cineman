import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Hls from 'hls.js'
import { shouldUseHlsJs } from '../lib/playback'
import {
  mapNativeStreams,
  mapResolvedStreams,
  nativeStreamsEndpoint,
  playableUrl,
  providerFailureMessage,
  rankProviderStreams,
  type ProviderStream,
  type ResolvedStream,
} from '../lib/providerApi'
import { loadCinemaProgress, saveCinemaProgress } from '../lib/cinemaProgress'
import type { TmdbDetail, TmdbEpisode, TmdbSeasonSummary } from '../lib/tmdb'
import { PlaybackBar } from './PlaybackBar'

type AddonManifest = {
  id: string
  name: string
  resources: Array<string | { name: string; types?: string[]; idPrefixes?: string[] }>
  types?: string[]
  idPrefixes?: string[]
}

type SavedAddon = { url: string; name: string }
type SelectedSource = { url: string; label: string; stream: ProviderStream }

type CinemaPlaybackProps = {
  detail: TmdbDetail
  season?: number
  episode?: number
  seasonOptions?: TmdbSeasonSummary[]
  episodes?: TmdbEpisode[]
  onSeasonChange?: (season: number) => void
  onEpisodeChange?: (episode: number) => void
}

const STORAGE_KEY = 'ipman.cinema.addons.v1'
const PROVIDER_API_URL = (import.meta.env.VITE_PROVIDER_API_URL ?? '').replace(/\/+$/, '')

function readAddons(): SavedAddon[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.url === 'string') : []
  } catch {
    return []
  }
}

function normalizeManifestUrl(raw: string): string {
  const url = new URL(raw.trim())
  if (url.protocol !== 'https:') throw new Error('Use an HTTPS add-on manifest URL.')
  if (url.username || url.password) throw new Error('Credentials must not be embedded in the manifest URL.')
  return url.toString()
}

function streamEndpoint(manifestUrl: string, mediaType: 'movie' | 'series', id: string) {
  const manifest = new URL(manifestUrl)
  const rawPath = manifest.pathname.endsWith('/manifest.json') ? manifest.pathname.slice(0, manifest.pathname.length - 14) : manifest.pathname
  const path = rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath
  return `${manifest.origin}${path}/stream/${mediaType}/${encodeURIComponent(id)}.json${manifest.search}`
}

function supportsStream(manifest: AddonManifest, type: 'movie' | 'series', id: string) {
  return (manifest.resources ?? []).some((resource) => {
    const name = typeof resource === 'string' ? resource : resource.name
    const types = typeof resource === 'string' ? manifest.types ?? [] : resource.types ?? manifest.types ?? []
    const prefixes = typeof resource === 'string' ? manifest.idPrefixes ?? [] : resource.idPrefixes ?? manifest.idPrefixes ?? []
    return name === 'stream' && types.includes(type) && (prefixes.length === 0 || prefixes.some((prefix) => id.startsWith(prefix)))
  })
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json', ...(init?.headers ?? {}) }, ...init })
  if (!response.ok) {
    let detail = ''
    try {
      const payload = await response.json() as { error?: string }
      detail = payload.error ? `: ${payload.error}` : ''
    } catch {
      detail = ''
    }
    throw new Error(`HTTP ${response.status}${detail}`)
  }
  return response.json() as Promise<T>
}

async function fetchProviderManifest(url: string): Promise<AddonManifest> {
  if (!PROVIDER_API_URL) return fetchJson<AddonManifest>(url)
  const result = await fetchJson<{ manifest: AddonManifest }>(`${PROVIDER_API_URL}/v1/manifest?url=${encodeURIComponent(url)}`)
  return result.manifest
}

export function CinemaPlayback({
  detail,
  season: suppliedSeason,
  episode: suppliedEpisode,
  seasonOptions = [],
  episodes = [],
  onSeasonChange,
  onEpisodeChange,
}: CinemaPlaybackProps) {
  const [addons, setAddons] = useState<SavedAddon[]>(readAddons)
  const [manifestUrl, setManifestUrl] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [streams, setStreams] = useState<ProviderStream[]>([])
  const [selected, setSelected] = useState<SelectedSource | null>(null)
  const [internalSeason, setInternalSeason] = useState(1)
  const [internalEpisode, setInternalEpisode] = useState(1)
  const videoRef = useRef<HTMLVideoElement>(null)
  const requestSeq = useRef(0)
  const attempted = useRef<Set<string>>(new Set())

  const mediaType = detail.mediaType === 'movie' ? 'movie' : 'series'
  const season = suppliedSeason ?? internalSeason
  const episode = suppliedEpisode ?? internalEpisode
  const contentId = useMemo(() => `tmdb:${detail.id}`, [detail.id])
  const progressKey = useMemo(() => `${contentId}:${mediaType}:${season}:${episode}`, [contentId, mediaType, season, episode])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(addons))
  }, [addons])

  const selectSource = useCallback((stream: ProviderStream) => {
    attempted.current.add(stream.url)
    if (stream.clearKeys) {
      setSelected(null)
      setMessage('This source uses ClearKey metadata that the browser player does not support. Choose another authorized source.')
      return
    }
    setSelected({
      url: stream.url,
      label: stream.name || stream.title || stream.provider,
      stream,
    })
  }, [])

  const findStreams = useCallback(async () => {
    const seq = ++requestSeq.current
    setBusy(true)
    setMessage('')
    setStreams([])
    setSelected(null)
    attempted.current.clear()
    const found: ProviderStream[] = []
    const failures: string[] = []
    try {
      if (PROVIDER_API_URL) {
        if (addons.length > 0) {
          try {
            const data = await fetchJson<{ streams: ResolvedStream[]; errors: string[] }>(`${PROVIDER_API_URL}/v1/resolve`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                providers: addons.map((addon) => ({ name: addon.name, url: addon.url })),
                media: { ids: [contentId, String(detail.id)], mediaType, season, episode },
              }),
            })
            found.push(...mapResolvedStreams(data.streams ?? []))
            failures.push(...(data.errors ?? []))
          } catch (error) {
            failures.push(`Connected add-ons: ${providerFailureMessage(error)}`)
          }
        }
        try {
          const response = await fetchJson<Parameters<typeof mapNativeStreams>[0]>(
            nativeStreamsEndpoint(PROVIDER_API_URL, detail.id, mediaType, season, episode),
          )
          const native = mapNativeStreams(response)
          found.push(...native.streams)
          failures.push(...native.failures)
        } catch (error) {
          failures.push(`Built-in sources: ${providerFailureMessage(error)}`)
        }
      } else {
        for (const addon of addons) {
          try {
            const manifest = await fetchJson<AddonManifest>(addon.url)
            const id = [contentId, String(detail.id)].find((candidate) => supportsStream(manifest, mediaType, candidate))
            if (!id) continue
            const resourceId = mediaType === 'movie' ? id : `${id}:${season}:${episode}`
            const data = await fetchJson<{ streams?: Array<{ name?: string; title?: string; description?: string; url?: string }> }>(streamEndpoint(addon.url, mediaType, resourceId))
            for (const stream of data.streams ?? []) {
              const url = playableUrl(stream.url)
              if (url) found.push({ provider: addon.name, name: stream.name, title: stream.title, description: stream.description, url })
            }
          } catch (error) {
            failures.push(`${addon.name}: ${providerFailureMessage(error)}`)
          }
        }
      }
    } catch (error) {
      failures.push(providerFailureMessage(error))
    }
    if (seq !== requestSeq.current) return
    const ranked = rankProviderStreams(found)
    setStreams(ranked)
    setMessage(ranked.length
      ? `Found ${ranked.length} playable source(s). The best authorized source was selected.`
      : failures.length
        ? `No playable sources returned. ${failures.join(' · ')}`
        : 'No compatible playable sources were returned for this title and episode.')
    const first = ranked.find((stream) => !stream.clearKeys && !stream.behaviorHints?.notWebReady) ?? ranked[0]
    if (first) selectSource(first)
    setBusy(false)
  }, [addons, contentId, detail.id, mediaType, season, episode, selectSource])

  useEffect(() => {
    const timer = window.setTimeout(() => void findStreams(), 200)
    return () => window.clearTimeout(timer)
  }, [findStreams])

  const handlePlaybackError = useCallback((errorMessage: string) => {
    const next = streams.find((stream) => !attempted.current.has(stream.url) && !stream.clearKeys && !stream.behaviorHints?.notWebReady)
    if (next) {
      selectSource(next)
      setMessage(`Retrying with another authorized source: ${next.name || next.title || next.provider}.`)
    } else {
      setMessage(`${errorMessage} No other authorized source is available.`)
    }
  }, [selectSource, streams])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !selected) return
    let hls: Hls | null = null
    const stream = selected.stream
    const isHls = new URL(selected.url).pathname.toLowerCase().endsWith('.m3u8')
    const onLoadedMetadata = () => {
      const progress = loadCinemaProgress(progressKey)
      if (progress && Number.isFinite(video.duration) && progress.positionMs > 0 && progress.positionMs < video.duration * 1000 - 5000) {
        video.currentTime = progress.positionMs / 1000
      }
    }
    const onTimeUpdate = () => {
      saveCinemaProgress(progressKey, {
        contentId,
        mediaType,
        season,
        episode,
        positionMs: video.currentTime * 1000,
        durationMs: Number.isFinite(video.duration) ? video.duration * 1000 : null,
        updatedAt: Date.now(),
      })
    }
    const onError = () => handlePlaybackError(video.error?.message ?? 'Playback failed.')
    video.addEventListener('loadedmetadata', onLoadedMetadata)
    video.addEventListener('timeupdate', onTimeUpdate)
    video.addEventListener('error', onError)
    if (shouldUseHlsJs(isHls, Hls.isSupported())) {
      hls = new Hls({
        enableWorker: true,
        backBufferLength: 30,
        xhrSetup: (xhr) => {
          for (const [name, value] of Object.entries(stream.headers ?? {})) xhr.setRequestHeader(name, value)
        },
      })
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) handlePlaybackError(`HLS ${data.type}: ${data.details}`)
      })
      hls.loadSource(selected.url)
      hls.attachMedia(video)
    } else {
      video.src = selected.url
      if (Object.keys(stream.headers ?? {}).length > 0) {
        setMessage('This source requires custom request headers. The native browser player cannot set them; another source may be required.')
      }
    }
    video.muted = true
    video.play().catch(() => setMessage('Press Play in the player controls to begin playback.'))
    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata)
      video.removeEventListener('timeupdate', onTimeUpdate)
      video.removeEventListener('error', onError)
      hls?.destroy()
      video.removeAttribute('src')
      video.load()
    }
  }, [contentId, handlePlaybackError, mediaType, progressKey, season, episode, selected])

  async function addAddon() {
    setBusy(true)
    setMessage('')
    try {
      const url = normalizeManifestUrl(manifestUrl)
      const manifest = await fetchProviderManifest(url)
      if (!manifest.name || !Array.isArray(manifest.resources)) throw new Error('The URL did not return a valid add-on manifest.')
      const hasStreamResource = (manifest.resources ?? []).some((resource) => {
        const name = typeof resource === 'string' ? resource : resource.name
        const types = typeof resource === 'string' ? manifest.types ?? [] : resource.types ?? manifest.types ?? []
        return name === 'stream' && types.some((type) => type === 'movie' || type === 'series')
      })
      if (!hasStreamResource) throw new Error('This add-on does not declare a movie or series stream resource.')
      setAddons((current) => current.some((item) => item.url === url) ? current : [...current, { url, name: manifest.name }])
      setManifestUrl('')
      setMessage(`Added ${manifest.name}. Select Find streams to query it.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not add this provider.')
    } finally {
      setBusy(false)
    }
  }

  const changeSeason = (value: number) => {
    const next = Math.max(1, value || 1)
    if (onSeasonChange) onSeasonChange(next)
    else setInternalSeason(next)
    if (onEpisodeChange) onEpisodeChange(1)
    else setInternalEpisode(1)
  }

  const changeEpisode = (value: number) => {
    const next = Math.max(1, value || 1)
    if (onEpisodeChange) onEpisodeChange(next)
    else setInternalEpisode(next)
  }

  const skipIntro = selected?.stream.behaviorHints?.skipIntroSeconds
    ? () => {
      if (videoRef.current) videoRef.current.currentTime += selected.stream.behaviorHints?.skipIntroSeconds ?? 0
    }
    : undefined

  return (
    <section className="cinema-playback" data-testid="cinema-playback">
      <div className="cinema-playback__heading">
        <h3>Watch</h3>
        <span>Playable sources</span>
      </div>

      {mediaType === 'series' && (
        <div className="cinema-playback__episode">
          {seasonOptions.length > 0 ? (
            <label>Season
              <select value={season} onChange={(event) => changeSeason(Number(event.target.value))}>
                {seasonOptions.map((option) => <option key={option.id} value={option.seasonNumber}>{option.name} ({option.episodeCount} episodes)</option>)}
              </select>
            </label>
          ) : (
            <label>Season <input type="number" min="1" max={Math.max(1, detail.seasons ?? 1)} value={season} onChange={(event) => changeSeason(Number(event.target.value))} /></label>
          )}
          {episodes.length > 0 ? (
            <div className="cinema-episodes" aria-label="Episodes">
              {episodes.map((item) => (
                <button key={item.id} className={item.episodeNumber === episode ? 'active' : ''} onClick={() => changeEpisode(item.episodeNumber)}>
                  <strong>E{item.episodeNumber}</strong><span>{item.name}</span>
                </button>
              ))}
            </div>
          ) : (
            <label>Episode <input type="number" min="1" value={episode} onChange={(event) => changeEpisode(Number(event.target.value))} /></label>
          )}
        </div>
      )}

      {selected && (
        <div className="cinema-playback__player">
          <div className="cinema-playback__now">Now playing · {selected.label}</div>
          <video ref={videoRef} playsInline preload="metadata">
            {selected.stream.subtitles?.flatMap((subtitle, index) => {
              const url = playableUrl(subtitle.url)
              return url ? [<track key={`${url}-${index}`} src={url} kind="subtitles" srcLang={subtitle.language} label={subtitle.name || subtitle.language || `Subtitle ${index + 1}`} default={index === 0} />] : []
            })}
          </video>
          <PlaybackBar
            videoRef={videoRef}
            sourceKey={selected.url}
            label="Cinema playback options"
            onRetry={() => setSelected((current) => current ? { ...current } : null)}
            onSkipIntro={skipIntro}
          />
        </div>
      )}

      <div className="cinema-playback__sources">
        {streams.map((item, index) => (
          <button key={`${item.provider}-${index}-${item.url}`} onClick={() => selectSource(item)}>
            <span>{item.name || item.title || 'Play source'}</span>
            <small>{item.provider}{item.quality ? ` · ${item.quality}` : ''}{item.size ? ` · ${item.size}` : ''}{item.language ? ` · ${item.language}` : ''}{item.subtitles?.length ? ` · ${item.subtitles.length} subtitle(s)` : ''}{item.clearKeys ? ' · browser DRM unsupported' : ''}</small>
          </button>
        ))}
      </div>

      <button className="cinema-playback__find" disabled={busy || (!PROVIDER_API_URL && addons.length === 0)} onClick={() => void findStreams()}>
        {busy ? 'Checking sources…' : 'Find streams'}
      </button>
      {message && <p className="cinema-playback__message" role="status">{message}</p>}

      <details className="cinema-playback__providers">
        <summary>Manage streaming providers</summary>
        <p>Built-in native sources are checked automatically when the provider engine is configured. You can also connect add-ons you are authorized to use; they must return browser-playable HTTP(S) URLs.</p>
        <div className="cinema-playback__add">
          <input aria-label="Add-on manifest URL" placeholder="https://provider.example/manifest.json" value={manifestUrl} onChange={(event) => setManifestUrl(event.target.value)} />
          <button disabled={busy || !manifestUrl.trim()} onClick={() => void addAddon()}>Add provider</button>
        </div>
        {addons.length > 0 ? (
          <ul>{addons.map((addon) => <li key={addon.url}><span>{addon.name}</span><button onClick={() => setAddons((current) => current.filter((item) => item.url !== addon.url))}>Remove</button></li>)}</ul>
        ) : <p>No streaming providers connected.</p>}
      </details>
    </section>
  )
}
