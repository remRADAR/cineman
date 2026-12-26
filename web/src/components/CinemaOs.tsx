import { useCallback, useEffect, useRef, useState } from 'react'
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

/** Movies & Series tab: TMDB trending/popular rows, search and a detail view. */
export function CinemaOs() {
  const apiKey = tmdbApiKey()
  const [rows, setRows] = useState<TmdbRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<TmdbItem[] | null>(null)
  const [detail, setDetail] = useState<TmdbDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const searchSeq = useRef(0)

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
    [apiKey],
  )

  if (!apiKey) {
    return (
      <main className="panel cinema" data-testid="movies-series">
        <h2>Movies & Series</h2>
        <p className="muted" data-testid="movies-series-no-key">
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
    <main className="panel cinema" data-testid="movies-series">
      <div className="cinema-head">
        <h2>Movies & Series</h2>
        <input
          className="search cinema-search"
          placeholder="Search movies and series"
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
        <div className="detail-overlay" onClick={() => setDetail(null)}>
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
                <button className="import-button" onClick={() => setDetail(null)}>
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
