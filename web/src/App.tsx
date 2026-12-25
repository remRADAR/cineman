import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Player } from './components/Player'
import { loadCatalogue } from './lib/catalogue'
import { createHttpStreamValidator, StreamRouter } from './lib/streamRouter'
import { PlaybackTelemetry } from './lib/telemetry'
import { ZapSessionGuard } from './lib/zapGuard'
import type { LiveTvChannel, RouteResult } from './lib/types'

type Tab = 'cinema' | 'livetv'

export default function App() {
  const [tab, setTab] = useState<Tab>('livetv')
  const [channels, setChannels] = useState<LiveTvChannel[]>([])
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string>('All')
  const [playing, setPlaying] = useState<{ channel: LiveTvChannel; route: RouteResult } | null>(null)
  const [status, setStatus] = useState<string>('')
  const [error, setError] = useState<string | null>(null)

  const guard = useRef(new ZapSessionGuard())
  const router = useRef(new StreamRouter(createHttpStreamValidator()))
  const telemetry = useRef(new PlaybackTelemetry())
  const selectionStartedAt = useRef<number>(0)
  const previousPlayingAt = useRef<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    loadCatalogue(controller.signal)
      .then(setChannels)
      .catch((e) => setError(e instanceof Error ? e.message : 'Catalogue failed'))
    return () => controller.abort()
  }, [])

  const groups = useMemo(() => ['All', ...Array.from(new Set(channels.map((c) => c.group))).sort()], [channels])
  const visible = useMemo(
    () =>
      channels.filter(
        (c) =>
          (group === 'All' || c.group === group) &&
          (query.trim() === '' || c.name.toLowerCase().includes(query.trim().toLowerCase())),
      ),
    [channels, group, query],
  )

  const selectChannel = useCallback(
    async (channel: LiveTvChannel) => {
      const token = guard.current.begin(channel.id)
      selectionStartedAt.current = performance.now()
      setError(null)
      setStatus(`Tuning ${channel.name}…`)
      const cold = previousPlayingAt.current === null
      telemetry.current.startSession(cold)
      telemetry.current.markSelection(0)

      const route = await router.current.route(
        channel.id,
        [{ url: channel.streamUrl, headers: channel.sourceHeaders, label: 'primary', isPrimary: true }],
        token.signal,
      )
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
    (message: string) => {
      telemetry.current.fail()
      if (playing) router.current.recordPlaybackOutcome(playing.route.source.url, false)
      setError(message)
    },
    [playing],
  )

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">iPMan</span>
        <nav>
          <button className={tab === 'cinema' ? 'active' : ''} onClick={() => setTab('cinema')}>
            CinemaOS
          </button>
          <button className={tab === 'livetv' ? 'active' : ''} onClick={() => setTab('livetv')}>
            Live TV
          </button>
        </nav>
      </header>

      {tab === 'cinema' && (
        <main className="panel">
          <h2>CinemaOS</h2>
          <p className="muted">
            On-demand catalogue browsing is the next milestone (ADR-0001 step 5). Live TV is available now.
          </p>
        </main>
      )}

      {tab === 'livetv' && (
        <main className="livetv">
          <div className="player-wrap">
            {playing ? (
              <Player
                url={playing.route.source.url}
                format={playing.route.format}
                onFirstFrame={onFirstFrame}
                onBufferingStart={() => telemetry.current.bufferingStart()}
                onBufferingEnd={() => telemetry.current.bufferingEnd()}
                onProgress={(ms) => telemetry.current.progress(ms)}
                onError={onError}
              />
            ) : (
              <div className="player placeholder">{status || 'Select a channel'}</div>
            )}
            {error && <div className="error">{error}</div>}
            {playing && <div className="now-playing">{playing.channel.name}</div>}
          </div>

          <aside className="sidebar">
            <input
              className="search"
              placeholder="Search channels"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select className="group" value={group} onChange={(e) => setGroup(e.target.value)}>
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            <ul className="channels">
              {visible.slice(0, 300).map((c) => (
                <li key={c.id}>
                  <button
                    className={playing?.channel.id === c.id ? 'channel active' : 'channel'}
                    onClick={() => selectChannel(c)}
                  >
                    {c.logoUrl && <img src={c.logoUrl} alt="" loading="lazy" />}
                    <span>{c.name}</span>
                    <small>{c.quality}</small>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        </main>
      )}
    </div>
  )
}
