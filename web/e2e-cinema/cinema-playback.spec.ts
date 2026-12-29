import { test, expect, type Page, type Route } from '@playwright/test'

const BASE_URL = 'http://127.0.0.1:4174'
const CATALOGUE = {
  version: 1,
  lastUpdated: 0,
  totalChannels: 1,
  verifiedLiveCount: 1,
  offlineCount: 0,
  verifiedLiveChannelIds: ['cinema-fixture-channel'],
  offlineChannelIds: [],
  channels: [{
    id: 'cinema-fixture-channel',
    name: 'Cinema Fixture Channel',
    group: 'Test',
    url: '/e2e/hls/index.m3u8',
    logo: null,
    quality: 'HD',
    country: 'United States',
    language: 'English',
    featured: false,
    description: null,
    backdrop: null,
    website: null,
    network: null,
  }],
}

const SERIES = {
  id: 42,
  media_type: 'tv',
  name: 'Fixture Series',
  overview: 'A deterministic Cinema provider test.',
  poster_path: null,
  backdrop_path: null,
  vote_average: 8,
  first_air_date: '2024-01-01',
  genres: [{ name: 'Drama' }],
  number_of_seasons: 1,
  seasons: [{ id: 420, name: 'Season 1', season_number: 1, episode_count: 2, poster_path: null }],
  status: 'Returning Series',
  tagline: 'Fixture tagline',
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

async function stubCatalogue(page: Page) {
  await page.route('**/channels-snapshot.json', (route) => json(route, CATALOGUE))
}

async function stubTmdb(page: Page) {
  await page.route('https://api.themoviedb.org/3/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/3/trending/all/week' || path === '/3/tv/popular') return json(route, { results: [SERIES] })
    if (path === '/3/movie/popular') return json(route, { results: [] })
    if (path === '/3/tv/42') return json(route, SERIES)
    if (path === '/3/tv/42/season/1') {
      return json(route, {
        name: 'Season 1',
        season_number: 1,
        episodes: [
          { id: 4201, name: 'Pilot', overview: 'First episode', episode_number: 1, season_number: 1, air_date: '2024-01-01', still_path: null, runtime: 30 },
          { id: 4202, name: 'Second', overview: 'Second episode', episode_number: 2, season_number: 1, air_date: '2024-01-08', still_path: null, runtime: 30 },
        ],
      })
    }
    return json(route, { error: `Unexpected fixture path: ${path}` }, 404)
  })
}

function providerPayload(episode: number) {
  const primaryName = episode === 2 ? 'Episode two primary' : 'Primary fixture'
  return {
    groups: [{
      providerId: 'cinemaos-fixture',
      streams: [
        {
          title: primaryName,
          name: primaryName,
          url: `${BASE_URL}/e2e/hls/index.m3u8?source=${episode}`,
          quality: '1080p',
          language: 'English',
          headers: { 'X-Fixture': 'authorized-test' },
          subtitles: [{ url: `${BASE_URL}/e2e/subtitles.vtt`, language: 'en', name: 'English' }],
          behaviorHints: { skipIntroSeconds: 5 },
        },
        {
          title: 'Fallback fixture',
          name: 'Fallback fixture',
          url: `${BASE_URL}/e2e/hls/index.m3u8?source=fallback`,
          quality: '720p',
        },
      ],
    }],
  }
}

async function stubProvider(page: Page, status = 200) {
  await page.route('**/v1/native/streams**', (route) => {
    if (status !== 200) return json(route, { error: 'unauthorized' }, status)
    const episode = Number(new URL(route.request().url()).searchParams.get('episode') ?? '1')
    return json(route, providerPayload(episode))
  })
}

async function openSeries(page: Page) {
  await page.goto('/')
  await page.waitForSelector('.cinema-preloader', { state: 'hidden' })
  await page.getByTestId('tab-cinema').click()
  await page.getByTestId('cinema-row-series').getByRole('button', { name: /Fixture Series/ }).click()
  await expect(page.getByTestId('cinema-detail')).toContainText('Fixture Series')
  await expect(page.getByTestId('cinema-playback')).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.clear())
  await stubCatalogue(page)
  await stubTmdb(page)
})

test('Cinema discovers sources, plays locally, and bounds fallback', async ({ page }) => {
  await stubProvider(page)
  await openSeries(page)
  await expect(page.getByText('Now playing · Primary fixture')).toBeVisible()
  const video = page.locator('.cinema-playback video')
  await expect(video).toBeVisible()
  await page.waitForFunction(() => {
    const element = document.querySelector('.cinema-playback video')
    return Boolean(element && element.readyState >= 2)
  })
  await expect(page.getByRole('button', { name: 'Play or pause' })).toBeVisible()

  await video.evaluate((element) => element.dispatchEvent(new Event('error')))
  await expect(page.getByText('Now playing · Fallback fixture')).toBeVisible()
  await video.evaluate((element) => element.dispatchEvent(new Event('error')))
  await expect(page.locator('.cinema-playback__message')).toContainText('No other authorized source is available')
})

test('Cinema episode selection triggers a new authorized discovery', async ({ page }) => {
  await stubProvider(page)
  await openSeries(page)
  await expect(page.getByText('Now playing · Primary fixture')).toBeVisible()
  await page.locator('.cinema-episodes button').nth(1).click()
  await expect(page.getByText('Now playing · Episode two primary')).toBeVisible()
})

test('Cinema reports provider authentication failure without playing', async ({ page }) => {
  await stubProvider(page, 401)
  await openSeries(page)
  await expect(page.locator('.cinema-playback__message')).toContainText('Provider authentication failed')
  await expect(page.locator('.cinema-playback video')).toHaveCount(0)
})
