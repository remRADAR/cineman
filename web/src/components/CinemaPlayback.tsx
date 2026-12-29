import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Player } from './Player'
import type { PlaybackErrorInput } from '../lib/playbackRecovery'
import type { TmdbDetail } from '../lib/tmdb'
import { PlaybackBar } from './PlaybackBar'

type AddonManifest = {
  id: string
  name: string
  resources: Array<string | { name: string; types?: string[]; idPrefixes?: string[] }>
  types?: string[]
  idPrefixes?: string[]
}

type StreamResult = {
  name?: string
  title?: string
  description?: string
  url?: string
  behaviorHints?: { bingeGroup?: string; notWebReady?: boolean }
}

type SavedAddon = { url: string; name: string }
type ResolvedStream = { provider: string; name?: string; title?: string; description?: string; url: string }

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
  const query = manifest.search
  const encodedId = encodeURIComponent(id)
  return `${manifest.origin}${path}/stream/${mediaType}/${encodedId}.json${query}`
}

function supportsStream(manifest: AddonManifest, type: 'movie' | 'series', id: string) {
  const resources = manifest.resources ?? []
  return resources.some((resource) => {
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
    } catch { /* response may not be JSON */ }
    throw new Error(`HTTP ${response.status}${detail}`)
  }
  return response.json() as Promise<T>
}

async function fetchProviderManifest(url: string): Promise<AddonManifest> {
  if (!PROVIDER_API_URL) return fetchJson<AddonManifest>(url)
  const result = await fetchJson<{ manifest: AddonManifest }>(
    `${PROVIDER_API_URL}/v1/manifest?url=${encodeURIComponent(url)}`,
  )
  return result.manifest
}

function playableUrl(raw: string | undefined): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.toString()
  } catch {
    return null
  }
}

/**
 * Browser-side Stremio-compatible stream resolver.
 * Providers are explicitly added by the operator; no third-party source is bundled or silently installed.
 * When configured, the Cloudflare Worker resolves provider metadata to avoid browser-side provider CORS failures.
 */
export function CinemaPlayback({ detail }: { detail: TmdbDetail }) {
  const [addons, setAddons] = useState<SavedAddon[]>(readAddons)
  const [manifestUrl, setManifestUrl] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [streams, setStreams] = useState<Array<{ addon: string; stream: StreamResult; url: string }>>([])
  const [season, setSeason] = useState(1)
  const [episode, setEpisode] = useState(1)
  const [selected, setSelected] = useState<{ url: string; label: string } | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const requestSequence = useRef(0)
  const triedSourcesRef = useRef<Set<string>>(new Set())

  const mediaType = detail.mediaType === 'movie' ? 'movie' : 'series'
  const contentId = useMemo(() => `tmdb:${detail.id}`, [detail.id])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(addons))
  }, [addons])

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

  const findStreams = useCallback(async () => {
    const requestId = ++requestSequence.current
    setBusy(true)
    setMessage('Checking built-in and connected sources…')
    setStreams([])
    setSelected(null)
    triedSourcesRef.current.clear()
    const idCandidates = [contentId, String(detail.id)]
    const found: Array<{ addon: string; stream: StreamResult; url: string }> = []
    const failures: string[] = []
    try {
      if (PROVIDER_API_URL) {
        if (addons.length > 0) {
          try {
            const data = await fetchJson<{ streams: ResolvedStream[]; errors: string[] }>(
              `${PROVIDER_API_URL}/v1/resolve`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  providers: addons.map((addon) => ({ name: addon.name, url: addon.url })),
                  media: { ids: idCandidates, mediaType, season, episode },
                }),
              },
            )
            for (const item of data.streams ?? []) {
              const url = playableUrl(item.url)
              if (url) found.push({
                addon: item.provider,
                stream: { name: item.name, title: item.title, description: item.description, url },
                url,
              })
            }
            failures.push(...(data.errors ?? []))
          } catch (error) {
            failures.push(`Connected add-ons: ${error instanceof Error ? error.message : 'lookup failed'}`)
          }
        }

        try {
          const nativeUrl = new URL(`${PROVIDER_API_URL}/v1/native/streams`)
          nativeUrl.searchParams.set('tmdbId', String(detail.id))
          nativeUrl.searchParams.set('type', mediaType === 'movie' ? 'movie' : 'tv')
          if (mediaType === 'series') {
            nativeUrl.searchParams.set('season', String(season))
            nativeUrl.searchParams.set('episode', String(episode))
          }
          const native = await fetchJson<{
            groups: Array<{ providerId: string; streams: Array<{
              title: string; name?: string; url: string; quality?: string; size?: string;
              language?: string; provider?: string; type?: string;
            }> }>
          }>(nativeUrl.toString())
          for (const group of native.groups ?? []) {
            for (const item of group.streams ?? []) {
              const url = playableUrl(item.url)
              if (!url) continue
              const label = item.provider || group.providerId.replace(/^cinemaos-/, '')
              found.push({
                addon: label,
                stream: {
                  name: item.name || item.title,
                  title: item.title,
                  description: [item.quality, item.size, item.language].filter(Boolean).join(' · '),
                  url,
                },
                url,
              })
            }
          }
        } catch (error) {
          failures.push(`Built-in sources: ${error instanceof Error ? error.message : 'lookup failed'}`)
        }
      } else {
        for (const addon of addons) {
          try {
            const manifest = await fetchJson<AddonManifest>(addon.url)
            const id = idCandidates.find((candidate) => supportsStream(manifest, mediaType, candidate))
            if (!id) continue
            const resourceId = mediaType === 'movie' ? id : `${id}:${season}:${episode}`
            const endpoint = streamEndpoint(addon.url, mediaType, resourceId)
            const data = await fetchJson<{ streams?: StreamResult[] }>(endpoint)
            for (const stream of data.streams ?? []) {
              const url = playableUrl(stream.url)
              if (url) found.push({ addon: addon.name, stream, url })
            }
          } catch (error) {
            failures.push(`${addon.name}: ${error instanceof Error ? error.message : 'request failed'}`)
          }
        }
      }
    } catch (error) {
      failures.push(error instanceof Error ? error.message : 'Provider engine request failed.')
    }
    if (requestId !== requestSequence.current) return
    setStreams(found)
    setMessage(found.length
      ? `Found ${found.length} playable web source(s).`
      : failures.length
        ? `No playable sources returned. ${failures.join(' · ')}.`
        : 'No compatible playable sources were returned for this title and episode.')
    setBusy(false)
  }, [addons, contentId, detail.id, mediaType, season, episode])

  useEffect(() => {
    if (!PROVIDER_API_URL && addons.length === 0) return
    void findStreams()
  }, [findStreams, addons.length])

  useEffect(() => () => {
    requestSequence.current += 1
  }, [])

  const handlePlaybackError = useCallback((input: PlaybackErrorInput) => {
    const failed = selected?.url
    if (failed) triedSourcesRef.current.add(failed)
    const next = streams.find((item) => !triedSourcesRef.current.has(item.url))
    if (next) {
      triedSourcesRef.current.add(next.url)
      setMessage(`Source failed (${input.message}). Trying ${next.addon}…`)
      setSelected({ url: next.url, label: next.stream.name || next.stream.title || next.addon })
      return
    }
    setMessage(`Playback failed: ${input.message}. No untried source remains for this title and episode.`)
    setSelected(null)
  }, [selected, streams])

  return (
    <section className="cinema-playback" data-testid="cinema-playback">
      <div className="cinema-playback__heading">
        <h3>Watch</h3>
        <span>Playable sources</span>
      </div>

      {mediaType === 'series' && (
        <div className="cinema-playback__episode">
          <label>Season <input type="number" min="1" max={Math.max(1, detail.seasons ?? 1)} value={season} onChange={(event) => setSeason(Math.max(1, Number(event.target.value) || 1))} /></label>
          <label>Episode <input type="number" min="1" value={episode} onChange={(event) => setEpisode(Math.max(1, Number(event.target.value) || 1))} /></label>
        </div>
      )}

      {selected && (
        <div className="cinema-playback__player">
          <div className="cinema-playback__now">Now playing · {selected.label}</div>
          <Player
            key={selected.url}
            url={selected.url}
            format={selected.url.toLowerCase().includes('.m3u8') ? 'hls' : 'progressive'}
            videoRef={videoRef}
            onFirstFrame={() => setMessage(`Playing · ${selected.label}`)}
            onBufferingStart={() => setMessage('Buffering…')}
            onBufferingEnd={() => setMessage(`Playing · ${selected.label}`)}
            onProgress={() => undefined}
            onError={handlePlaybackError}
          />
          <PlaybackBar videoRef={videoRef} sourceKey={selected.url} label="Cinema playback options" />
        </div>
      )}

      <div className="cinema-playback__sources">
        {streams.map((item, index) => (
          <button key={`${item.addon}-${index}-${item.url}`} onClick={() => {
            triedSourcesRef.current.clear()
            triedSourcesRef.current.add(item.url)
            setSelected({ url: item.url, label: item.stream.name || item.stream.title || item.addon })
            setMessage(`Starting ${item.addon}…`)
          }}>
            <span>{item.stream.name || item.stream.title || 'Play source'}</span>
            <small>{item.addon}{item.stream.description ? ` · ${item.stream.description}` : ''}</small>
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