import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { CinemaOs } from './components/CinemaOs'
import { CinemaSignalMark, CinemaSignalPreloader } from './components/CinemaSignal'
import { Player } from './components/Player'
import { PlaybackBar } from './components/PlaybackBar'
import { PlaylistImport } from './components/PlaylistImport'
import { LiveTvHero } from './components/LiveTvHero'
import { loadCatalogue } from './lib/catalogue'
import { loadFavorites, loadHistory, recordHistoryId, toggleFavoriteId } from './lib/channelState'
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
  const [favorites, setFavorites] = useState<string[]>(loadFavorites)
  const [history, setHistory] = useState<string[]>(loadHistory)
  const [detailChannel, setDetailChannel] = useState<LiveTvChannel | null>(null)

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

  const importedChannels = useMemo(() => playlists.flatMap((p) => p.channels), [playlists])
  const allChannels = useMemo(() => [...importedChannels, ...channels], [importedChannels, channels])

  const groups = useMemo(() => ['All', ...Array.from(new Set(allChannels.map((c) => c.group))).sort()], [allChannels])
  const favoriteChannels = useMemo(() => allChannels.filter((channel) => favorites.includes(channel.id)), [allChannels, favorites])
  const recentChannels = useMemo(() => history.map((id) => allChannels.find((channel) => channel.id === id)).filter((channel): channel is LiveTvChannel => Boolean(channel)), [allChannels, history])
  const featuredChannels = useMemo(() => allChannels.filter((channel) => channel.featured && (channel.backdropUrl || channel.logoUrl)).slice(0, 6), [allChannels])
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

  const toggleFavorite = useCallback((id: string) => {
    setFavorites(toggleFavoriteId(id))
  }, [])

  const onChannelListKeyDown = useCallback((event: ReactKeyboardEvent<HTMLUListElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button.channel'))
    if (buttons.length === 0) return
    event.preventDefault()
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : event.key === 'ArrowDown' ? Math.min(buttons.length - 1, current + 1) : Math.max(0, current - 1)
    buttons[next]?.focus()
  }, [])

  const selectChannel = useCallback(
    async (channel: LiveTvChannel) => {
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
      setHistory(recordHistoryId(channel.id))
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

  const renderChannel = (channel: LiveTvChannel, testId = 'channel-item') => (
    <li key={channel.id}>
      <button
        className={playing?.channel.id === channel.id ? 'channel active' : 'channel'}
        data-testid={testId}
        onClick={() => void selectChannel(channel)}
        aria-label={`Play ${channel.name}`}
      >
        <span className="channel-logo">
          {channel.logoUrl ? <img src={channel.logoUrl} alt="" loading="lazy" /> : <span className="channel-logo-fallback">{channel.name.slice(0, 1).toUpperCase()}</span>}
        </span>
        <span className="channel-meta">
          <span className="channel-name">{channel.name}</span>
          <small>{channel.quality || channel.group}</small>
        </span>
      </button>
      <button className="channel-details-button" onClick={() => setDetailChannel(channel)} aria-label={`Details for ${channel.name}`}>Details</button>
    </li>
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

      {tab === 'livetv' && !playing && <LiveTvHero channels={featuredChannels} onPlay={(channel) => void selectChannel(channel)} onDetails={setDetailChannel} />}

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
              />
            ) : (
              <div className="player placeholder" data-testid="player-placeholder">
                {status || 'Select a channel'}
              </div>
            )}
            {playing && <PlaybackBar videoRef={liveVideoRef} sourceKey={playing.route.source.url} label="Live TV playback options" />}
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
            {(favoriteChannels.length > 0 || recentChannels.length > 0) && (
              <div className="channel-collections">
                {favoriteChannels.length > 0 && (
                  <section>
                    <h3>My favorites</h3>
                    <ul className="channels channels--compact" data-testid="favorite-channel-list">
                      {favoriteChannels.map((channel) => renderChannel(channel, 'favorite-channel-item'))}
                    </ul>
                  </section>
                )}
                {recentChannels.length > 0 && (
                  <section>
                    <h3>Continue watching</h3>
                    <ul className="channels channels--compact" data-testid="recent-channel-list">
                      {recentChannels.map((channel) => renderChannel(channel, 'recent-channel-item'))}
                    </ul>
                  </section>
                )}
              </div>
            )}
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
            <ul className="channels" data-testid="channel-list" onKeyDown={onChannelListKeyDown}>
              {visible.slice(0, visibleLimit).map((channel) => renderChannel(channel))}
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

      {detailChannel && (
        <div className="detail-overlay" onClick={() => setDetailChannel(null)}>
          <div className="detail live-tv-detail" role="dialog" aria-modal="true" aria-label={`${detailChannel.name} details`} onClick={(event) => event.stopPropagation()}>
            {(detailChannel.backdropUrl || detailChannel.logoUrl) && <img className="detail-backdrop" src={detailChannel.backdropUrl || detailChannel.logoUrl || undefined} alt="" />}
            <h2>{detailChannel.name}</h2>
            <p className="muted">{[detailChannel.group, detailChannel.country, detailChannel.language, detailChannel.quality].filter(Boolean).join(' · ')}</p>
            {detailChannel.description && <p>{detailChannel.description}</p>}
            <div className="live-tv-detail__actions">
              <button onClick={() => { setDetailChannel(null); void selectChannel(detailChannel) }}>Play channel</button>
              <button onClick={() => toggleFavorite(detailChannel.id)}>{favorites.includes(detailChannel.id) ? 'Remove favorite' : 'Add favorite'}</button>
              <button onClick={() => setDetailChannel(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      <footer className="site-footer" data-testid="site-footer">
        <span>© {new Date().getFullYear()} REM</span>
      </footer>
    </div>
  )
}
