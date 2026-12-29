import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CinemaOs } from './components/CinemaOs'
import { CinemaSignalMark, CinemaSignalPreloader } from './components/CinemaSignal'
import { Player } from './components/Player'
import { PlaybackBar } from './components/PlaybackBar'
import { PlaylistImport } from './components/PlaylistImport'
import { loadCatalogue } from './lib/catalogue'
import { loadDataSaver, saveDataSaver } from './lib/dataSaver'
import { loadPlaylists, savePlaylists, type ImportedPlaylist } from './lib/playlists'
import { createHttpStreamValidator, StreamRouter } from './lib/streamRouter'
import { PlaybackRecoveryController, type PlaybackErrorInput } from './lib/playbackRecovery'
import { defaultAdapters, resolveCandidates } from './lib/providerAdapters'
import { rankCandidates } from './lib/regionalRouting'
import { PlaybackTelemetry } from './lib/telemetry'
import { ZapSessionGuard } from './lib/zapGuard'
import type { LiveTvChannel, RouteResult } from './lib/types'

type Tab = 'cinema' | 'livetv'

export default function App() {
  const [tab, setTab] = useState<Tab>('livetv')
  const [channels, setChannels] = useState<LiveTvChannel[]>([])
  const [catalogueLoading, setCatalogueLoading] = useState(true)
  const [visibleLimit, setVisibleLimit] = useState(300)
  const [playlists, setPlaylists] = useState<ImportedPlaylist[]>(() => loadPlaylists())
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string>('All')
  const [playing, setPlaying] = useState<{ channel: LiveTvChannel; route: RouteResult } | null>(null)
  const [status, setStatus] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [dataSaver, setDataSaver] = useState(loadDataSaver)

  const liveVideoRef = useRef<HTMLVideoElement>(null)
  const guard = useRef(new ZapSessionGuard())
  const router = useRef(new StreamRouter(createHttpStreamValidator()))
  const recovery = useRef(new PlaybackRecoveryController(router.current))
  const sourcesRef = useRef<{ channel: LiveTvChannel; sources: { url: string; headers: Record<string, string>; label: string; isPrimary: boolean }[] } | null>(null)
  const telemetry = useRef(new PlaybackTelemetry())
  const selectionStartedAt = useRef<number>(0)
  const previousPlayingAt = useRef<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    loadCatalogue(controller.signal)
      .then(setChannels)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Catalogue failed')
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogueLoading(false)
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const handleOffline = () => setError('You are offline. Connect to Wi-Fi or mobile data to watch live TV.')
    const handleOnline = () => setError((current) => current?.startsWith('You are offline.') ? null : current)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  const importedChannels = useMemo(() => playlists.flatMap((p) => p.channels), [playlists])
  const allChannels = useMemo(() => [...importedChannels, ...channels], [importedChannels, channels])

  const groups = useMemo(() => ['All', ...Array.from(new Set(allChannels.map((c) => c.group))).sort()], [allChannels])
  const visible = useMemo(
    () =>
      allChannels.filter(
        (c) =>
          (group === 'All' || c.group === group) &&
          (query.trim() === '' || c.name.toLowerCase().includes(query.trim().toLowerCase())),
      ),
    [allChannels, group, query],
  )

  useEffect(() => setVisibleLimit(300), [query, group])

  const onImported = useCallback((playlist: ImportedPlaylist) => {
    setPlaylists((prev) => {
      const next = [...prev, playlist]
      savePlaylists(next)
      return next
    })
    setError(null)
  }, [])

  const removePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => {
      const next = prev.filter((p) => p.id !== id)
      savePlaylists(next)
      return next
    })
  }, [])

  const onDataSaverChange = useCallback((enabled: boolean) => {
    setDataSaver(enabled)
    saveDataSaver(enabled)
  }, [])

  const selectChannel = useCallback(
    async (channel: LiveTvChannel) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStatus('')
        setError('You are offline. Connect to Wi-Fi or mobile data to watch live TV.')
        return
      }
      const token = guard.current.begin(channel.id)
      selectionStartedAt.current = performance.now()
      setError(null)
      setStatus(`Tuning ${channel.name}…`)
      const cold = previousPlayingAt.current === null
      telemetry.current.startSession(cold)
      telemetry.current.markSelection(0)

      // Candidates come only from real adapters (snapshot URL + playlist alternates).
      const resolved = resolveCandidates(channel, defaultAdapters())
      const ranked = rankCandidates(resolved.candidates, { viewerRegion: channel.countryCode })
      const sources = ranked.map((c) => c.source)
      sourcesRef.current = { channel, sources }
      recovery.current.reset()
      const route = await router.current.route(channel.id, sources, token.signal)
      if (!guard.current.isCurrent(token)) return
      if (!route) {
        telemetry.current.fail()
        telemetry.current.endSession()
        setStatus('')
        setError(`${channel.name} is unavailable right now.`)
        return
      }
      telemetry.current.markResolution(route.resolutionMs)
      if (!guard.current.commit(token)) return
      setPlaying({ channel, route })
      setStatus('')
    },
    [],
  )

  const onFirstFrame = useCallback(() => {
    const now = performance.now()
    telemetry.current.markFirstFrame(now - selectionStartedAt.current)
    if (previousPlayingAt.current !== null) telemetry.current.markZap(now - previousPlayingAt.current)
    previousPlayingAt.current = now
  }, [])

  const onError = useCallback(
    async (input: PlaybackErrorInput) => {
      const current = sourcesRef.current
      if (!current) return
      const failedUrl = playing?.route.source.url
      if (!failedUrl) return
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        telemetry.current.fail()
        setStatus('')
        setError('You are offline. Reconnect to Wi-Fi or mobile data to continue live TV.')
        return
      }
      setStatus('Recovering…')
      const outcome = await recovery.current.recover(
        current.channel.id,
        current.sources,
        failedUrl,
        input,
        new AbortController().signal,
      )
      if (outcome.route) {
        telemetry.current.markResolution(outcome.route.resolutionMs)
        setPlaying({ channel: current.channel, route: outcome.route })
        setStatus('')
        setError(null)
        return
      }
      telemetry.current.fail()
      setStatus('')
      setError(
        outcome.lastFailure
          ? `${current.channel.name}: ${outcome.lastFailure.reason}. No other source is available.`
          : `${current.channel.name} is unavailable right now.`,
      )
    },
    [playing],
  )

  return (
    <div className={`app ${tab === 'livetv' ? 'app--livetv' : ''}`}>
      <CinemaSignalPreloader />
      <header className="topbar">
        <CinemaSignalMark className="topbar-logo" />
        <nav>
          <button
            className={tab === 'cinema' ? 'active' : ''}
            data-testid="tab-cinema"
            onClick={() => setTab('cinema')}
          >
            Cinema
          </button>
          <button
            className={tab === 'livetv' ? 'active' : ''}
            data-testid="tab-livetv"
            onClick={() => setTab('livetv')}
          >
            Live TV
          </button>
        </nav>
      </header>

      {tab === 'cinema' && <CinemaOs />}

      {tab === 'livetv' && (
        <main className="livetv">
          <div className="player-wrap">
            {playing ? (
              <Player
                url={playing.route.source.url}
                format={playing.route.format}
                videoRef={liveVideoRef}
                onFirstFrame={onFirstFrame}
                onBufferingStart={() => telemetry.current.bufferingStart()}
                onBufferingEnd={() => telemetry.current.bufferingEnd()}
                onProgress={(ms) => telemetry.current.progress(ms)}
                onError={onError}
                dataSaver={dataSaver}
              />
            ) : (
              <div className="player placeholder" data-testid="player-placeholder">
                {status || 'Select a channel'}
              </div>
            )}
            {playing && <PlaybackBar videoRef={liveVideoRef} sourceKey={playing.route.source.url} label="Live TV playback options" dataSaver={dataSaver} onDataSaverChange={onDataSaverChange} />}
            {error && (
              <div className="error" role="alert" data-testid="livetv-error">
                {error}
              </div>
            )}
            {playing && (
              <div className="now-playing" data-testid="now-playing">
                {playing.channel.name}
              </div>
            )}
          </div>

          <aside className="sidebar">
            <div className="catalogue-status" data-testid="catalogue-status">
              {catalogueLoading
                ? 'Loading channel catalogue…'
                : `${channels.length.toLocaleString()} channels available`}
            </div>
            <details className="playlist-tools">
              <summary>Import a personal playlist (optional)</summary>
              <PlaylistImport onImported={onImported} />
            </details>
            {playlists.length > 0 && (
              <ul className="playlists" data-testid="playlist-list">
                {playlists.map((p) => (
                  <li key={p.id}>
                    <span>
                      {p.name} <small>{p.channelCount} channels</small>
                    </span>
                    <button onClick={() => removePlaylist(p.id)} aria-label={`Remove ${p.name}`}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="channel-filters">
              <input
                className="search"
                placeholder="Search channels"
                value={query}
                data-testid="channel-search"
                onChange={(e) => setQuery(e.target.value)}
              />
              <select className="group" value={group} onChange={(e) => setGroup(e.target.value)}>
                {groups.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </div>
            <ul className="channels" data-testid="channel-list">
              {visible.slice(0, visibleLimit).map((c) => (
                <li key={c.id}>
                  <button
                    className={playing?.channel.id === c.id ? 'channel active' : 'channel'}
                    data-testid="channel-item"
                    onClick={() => selectChannel(c)}
                    aria-label={`Play ${c.name}`}
                  >
                    <span className="channel-logo">
                      {c.logoUrl ? (
                        <img src={c.logoUrl} alt="" loading="lazy" />
                      ) : (
                        <span className="channel-logo-fallback">{c.name.slice(0, 1).toUpperCase()}</span>
                      )}
                    </span>
                    <span className="channel-meta">
                      <span className="channel-name">{c.name}</span>
                      <small>{c.quality || c.group}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {visible.length > visibleLimit && (
              <button
                className="load-more"
                onClick={() => setVisibleLimit((limit) => Math.min(limit + 300, visible.length))}
              >
                Show more channels ({visible.length - visibleLimit} remaining)
              </button>
            )}
          </aside>
        </main>
      )}

      <footer className="site-footer" data-testid="site-footer">
        <span>© {new Date().getFullYear()} REM</span>
      </footer>
    </div>
  )
}
