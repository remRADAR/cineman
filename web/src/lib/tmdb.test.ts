import { describe, expect, it } from 'vitest'
import { buildTmdbUrl, mapTmdbDetail, mapTmdbItem, posterUrl, backdropUrl } from './tmdb'

describe('tmdb client', () => {
  it('builds the same URL shape as TmdbService.kt', () => {
    expect(buildTmdbUrl('trending/all/week', 'KEY')).toBe(
      'https://api.themoviedb.org/3/trending/all/week?api_key=KEY',
    )
    expect(buildTmdbUrl('/search/multi', 'KEY', { query: 'dune', include_adult: 'false' })).toBe(
      'https://api.themoviedb.org/3/search/multi?api_key=KEY&query=dune&include_adult=false',
    )
  })

  it('maps movie and tv items', () => {
    const movie = mapTmdbItem({ id: 1, media_type: 'movie', title: 'Dune', poster_path: '/p.jpg', vote_average: 8.1, release_date: '2021-10-22' })
    expect(movie).toMatchObject({ mediaType: 'movie', title: 'Dune', releaseDate: '2021-10-22' })
    const tv = mapTmdbItem({ id: 2, media_type: 'tv', name: 'Severance', first_air_date: '2022-02-18' })
    expect(tv).toMatchObject({ mediaType: 'tv', title: 'Severance', releaseDate: '2022-02-18' })
  })

  it('infers media type when media_type is absent', () => {
    expect(mapTmdbItem({ id: 3, title: 'A Movie' }).mediaType).toBe('movie')
    expect(mapTmdbItem({ id: 4, name: 'A Show' }).mediaType).toBe('tv')
  })

  it('maps detail metadata', () => {
    const d = mapTmdbDetail(
      { id: 1, title: 'Dune', genres: [{ name: 'Science Fiction' }, { name: 'Adventure' }], runtime: 155, tagline: 'Long live the fighters.' },
      'movie',
    )
    expect(d.genres).toEqual(['Science Fiction', 'Adventure'])
    expect(d.runtimeMinutes).toBe(155)
    expect(d.tagline).toBe('Long live the fighters.')
  })

  it('maps season and episode metadata for series navigation', () => {
    const detail = mapTmdbDetail({
      id: 2,
      name: 'Severance',
      number_of_seasons: 1,
      seasons: [{ id: 10, name: 'Season 1', season_number: 1, episode_count: 2, poster_path: '/season.jpg' }],
    }, 'tv')
    expect(detail.seasonSummaries).toEqual([{ id: 10, name: 'Season 1', seasonNumber: 1, episodeCount: 2, posterPath: '/season.jpg' }])
  })

  it('builds image URLs', () => {
    expect(posterUrl('/p.jpg')).toBe('https://image.tmdb.org/t/p/w500/p.jpg')
    expect(backdropUrl('/b.jpg')).toBe('https://image.tmdb.org/t/p/w1280/b.jpg')
    expect(posterUrl(null)).toBeNull()
  })
})
