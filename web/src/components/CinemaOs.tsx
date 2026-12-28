import { useCallback, useEffect, useRef, useState } from 'react'
import { CinemaPlayback } from './CinemaPlayback'
import {
  backdropUrl,
  fetchDetail,
  loadCinemaRows,
  posterUrl,
  searchTmdb,
  tmdbApiKey,
  TmdbError,
  type TmdbDetail,
  type TmdbItem,
  type TmdbRow,
} from '../lib/tmdb'

/** Cinema tab: TMDB trending/popular rows, search and a detail view. */
export function CinemaOs({
  deepLink,
  onOpenTitle,
  onCloseTitle,
}: {
  deepLink?: { mediaType: 'movie' | 'tv'; id: number } | null
  onOpenTitle?: (mediaType: 'movie' | 'tv', id: number) => void
  onCloseTitle?: () => void
} = {}) {
  const apiKey = tmdbApiKey()
  const [rows, setRows] = useState<TmdbRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<TmdbItem[] | null>(null)
  const [detail, setDetail] = useState<TmdbDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const searchSeq = useRef(0)
  const [heroIndex, setHeroIndex] = useState(0)
  const [heroPaused, setHeroPaused] = useState(false)

  useEffect(() => {
    if (!apiKey) return
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    loadCinemaRows(apiKey, controller.signal)
      .then(setRows)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof TmdbError ? e.message : 'Could not load the catalogue.')
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [apiKey])

  const runSearch = useCallback(
    async (q: string) => {
      const seq = ++searchSeq.current
      if (!q.trim()) {
        setResults(null)
        return
      }
      try {
        const items = await searchTmdb(apiKey, q.trim())
        if (seq === searchSeq.current) setResults(items)
      } catch (e) {
        if (seq === searchSeq.current) setError(e instanceof TmdbError ? e.message : 'Search failed.')
      }
    },
    [apiKey],
  )

  const openDetail = useCallback(
    async (item: TmdbItem) => {
      onOpenTitle?.(item.mediaType, item.id)
      setDetailLoading(true)
      setError(null)
      try {
        setDetail(await fetchDetail(apiKey, item.mediaType, item.id))
      } catch (e) {
        setError(e instanceof TmdbError ? e.message : 'Could not load details.')
      } finally {
        setDetailLoading(false)
      }
    },
    [apiKey, onOpenTitle],
  )

  // Deep link: /cinema/title/:type/:id opens that title's detail view.
  const deepLinkKey = deepLink ? `${deepLink.mediaType}-${deepLink.id}` : null
  const deepLinkHandled = useRef<string | null>(null)
  useEffect(() => {
    if (!deepLink || !apiKey) return
    if (deepLinkHandled.current === deepLinkKey) return
    deepLinkHandled.current = deepLinkKey
    setDetailLoading(true)
    setError(null)
    fetchDetail(apiKey, deepLink.mediaType, deepLink.id)
      .then(setDetail)
      .catch((e) => setError(e instanceof TmdbError ? e.message : 'Could not load details.'))
      .finally(() => setDetailLoading(false))
  }, [deepLink, deepLinkKey, apiKey])

  const closeDetail = useCallback(() => {
    setDetail(null)
    onCloseTitle?.()
  }, [onCloseTitle])

  const heroItems = rows.find((row) => row.key === 'trending')?.items.filter((item) => Boolean(item.backdropPath)) ?? []
  const activeHero = heroItems.length > 0 ? heroItems[heroIndex % heroItems.length] : null

  useEffect(() => {
    if (heroPaused || heroItems.length < 2 || results !== null || detail) return
    const timer = window.setInterval(() => setHeroIndex((index) => (index + 1) % heroItems.length), 8000)
    return () => window.clearInterval(timer)
  }, [heroItems.length, heroPaused, results, detail])

  if (!apiKey) {
    return (
      <main className="panel cinema" data-testid="cinemaos">
        <h2>Cinema</h2>
        <p className="muted" data-testid="cinemaos-no-key">
          The TMDB catalogue needs an API key. Set <code>VITE_TMDB_API_KEY</code> at build time (see web/README.md).
        </p>
      </main>
    )
  }

  const card = (item: TmdbItem) => (
    <button key={`${item.mediaType}-${item.id}`} className="card" onClick={() => openDetail(item)}>
      {posterUrl(item.posterPath) ? (
        <img src={posterUrl(item.posterPath)!} alt="" loading="lazy" />
      ) : (
        <div className="card-poster-empty" />
      )}
      <span className="card-title">{item.title}</span>
      <small>
        {item.mediaType === 'movie' ? 'Movie' : 'Series'}
        {item.releaseDate ? ` · ${item.releaseDate.slice(0, 4)}` : ''}
      </small>
    </button>
  )

  return (
    <main className="panel cinema" data-testid="cinemaos">
      {results === null && activeHero && (
        <section
          className="cinema-hero"
          data-testid="cinema-hero"
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          onFocusCapture={() => setHeroPaused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHeroPaused(false)
          }}
        >
          {backdropUrl(activeHero.backdropPath) && (
            <img
              className="cinema-hero__backdrop"
              src={backdropUrl(activeHero.backdropPath)!}
              alt=""
              fetchPriority="high"
            />
          )}
          <div className="cinema-hero__content">
            <div className="cinema-hero__eyebrow"><span /> FEATURED IN CINEMA</div>
            <div className="cinema-hero__meta">
              <span>{activeHero.mediaType === 'movie' ? 'FILM' : 'SERIES'}</span>
              {activeHero.releaseDate && <span>{activeHero.releaseDate.slice(0, 4)}</span>}
              {activeHero.voteAverage > 0 && <span>★ {activeHero.voteAverage.toFixed(1)}</span>}
            </div>
            <h1 key={activeHero.id} className="cinema-hero__title">{activeHero.title}</h1>
            <p className="cinema-hero__overview">
              {activeHero.overview || 'Discover the stories everyone is talking about.'}
            </p>
            <div className="cinema-hero__actions">
              <button className="cinema-hero__primary" onClick={() => openDetail(activeHero)}>
                Explore title
              </button>
              <button
                className="cinema-hero__secondary"
                onClick={() => document.getElementById('cinema-library')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                Browse collection
              </button>
            </div>
          </div>
          {heroItems.length > 1 && (
            <div className="cinema-hero__pager" aria-label="Featured titles">
              {heroItems.slice(0, 8).map((item, index) => (
                <button
                  key={item.id}
                  className={index === heroIndex % heroItems.length ? 'active' : ''}
                  aria-label={`Show featured title ${index + 1}: ${item.title}`}
                  aria-current={index === heroIndex % heroItems.length ? 'true' : undefined}
                  onClick={() => setHeroIndex(index)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <div className="cinema-head" id="cinema-library">
        <h2>Cinema</h2>
        <input
          className="search cinema-search"
          placeholder="Search cinema"
          value={query}
          data-testid="cinema-search"
          onChange={(e) => {
            setQuery(e.target.value)
            void runSearch(e.target.value)
          }}
        />
      </div>

      {error && (
        <div className="error inline" role="alert" data-testid="cinema-error">
          {error}
        </div>
      )}
      {loading && <p className="muted">Loading catalogue…</p>}

      {results !== null ? (
        <section data-testid="cinema-results">
          <h3>Results for “{query}”</h3>
          {results.length === 0 ? (
            <p className="muted">No matches.</p>
          ) : (
            <div className="card-grid">{results.map(card)}</div>
          )}
        </section>
      ) : (
        rows.map((row) => (
          <section key={row.key} data-testid={`cinema-row-${row.key}`}>
            <h3>{row.title}</h3>
            <div className="card-grid">{row.items.map(card)}</div>
          </section>
        ))
      )}

      {(detail || detailLoading) && (
        <div className="detail-overlay" onClick={closeDetail}>
          <div className="detail" onClick={(e) => e.stopPropagation()} data-testid="cinema-detail">
            {detailLoading || !detail ? (
              <p className="muted">Loading details…</p>
            ) : (
              <>
                {backdropUrl(detail.backdropPath) && (
                  <img className="detail-backdrop" src={backdropUrl(detail.backdropPath)!} alt="" />
                )}
                <h2>{detail.title}</h2>
                <p className="muted">
                  {detail.mediaType === 'movie' ? 'Movie' : 'Series'}
                  {detail.releaseDate ? ` · ${detail.releaseDate}` : ''}
                  {detail.runtimeMinutes ? ` · ${detail.runtimeMinutes} min` : ''}
                  {detail.seasons ? ` · ${detail.seasons} season${detail.seasons === 1 ? '' : 's'}` : ''}
                  {detail.voteAverage ? ` · ★ ${detail.voteAverage.toFixed(1)}` : ''}
                </p>
                {detail.tagline && <p className="tagline">{detail.tagline}</p>}
                {detail.genres.length > 0 && <p className="genres">{detail.genres.join(' · ')}</p>}
                <p>{detail.overview || 'No overview available.'}</p>
                <CinemaPlayback detail={detail} />
                <button className="import-button" onClick={closeDetail}>
                  Close
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
