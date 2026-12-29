import { test, expect, type Page } from '@playwright/test'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const SNAPSHOT = {
  version: 1,
  lastUpdated: 0,
  totalChannels: 2,
  verifiedLiveCount: 2,
  offlineCount: 0,
  verifiedLiveChannelIds: ['e2e-one', 'e2e-two'],
  offlineChannelIds: [],
  channels: [
    {
      id: 'e2e-one',
      name: 'E2E One',
      group: 'Test',
      url: '/e2e/hls/index.m3u8',
      logo: null,
      quality: 'HD',
      country: 'United States',
      language: 'English',
      featured: true,
      description: null,
      backdrop: null,
      website: null,
      network: null,
    },
    {
      id: 'e2e-two',
      name: 'E2E Two',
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
    },
  ],
}

async function stubCatalogue(page: Page) {
  await page.route('**/channels-snapshot.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SNAPSHOT) }),
  )
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-cleared')) {
      localStorage.clear()
      sessionStorage.setItem('e2e-cleared', '1')
    }
  })
  await stubCatalogue(page)
})

test('app loads with the iPMAN TV signal mark and responsive channel grid', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.topbar-logo img')).toHaveAttribute('src', '/branding/ipman-logo-clean.svg')
  await expect(page.getByTestId('channel-list')).toBeVisible()
  await expect(page.getByTestId('channel-list')).toHaveCSS('display', 'grid')
  await expect(page.getByTestId('channel-item')).toHaveCount(2)
  await expect(page.getByTestId('channel-item').first()).toContainText('E2E One')
  await expect(page.getByTestId('tab-cinema')).toHaveText('Cinema')
  await expect(page.getByTestId('site-footer')).toHaveText(/© \d{4} REM/)
})

test('channel selection starts playback and reports time-to-first-frame', async ({ page }) => {
  await page.goto('/')
  const clickedAt = Date.now()
  await page.getByTestId('channel-item').first().click()
  await expect(page.getByTestId('now-playing')).toHaveText('E2E One')
  const video = page.locator('video')
  await expect(video).toBeVisible()
  // First rendered frame: currentTime advances past 0.
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return !!v && v.readyState >= 2 && v.currentTime > 0
  }, undefined, { timeout: 30_000 })
  const ttffMs = Date.now() - clickedAt
  const ttff = await page.evaluate(() => {
    const v = document.querySelector('video') as HTMLVideoElement
    return { currentTime: v.currentTime, readyState: v.readyState, videoWidth: v.videoWidth }
  })
  expect(ttff.videoWidth).toBeGreaterThan(0)
  mkdirSync('e2e-results', { recursive: true })
  writeFileSync(
    'e2e-results/ttff.json',
    JSON.stringify({ ttffMs, ...ttff, measuredAt: new Date().toISOString() }, null, 2),
  )
  console.log(`TTFF (click -> first frame, local HLS, headless Chromium): ${ttffMs} ms`)
})

test('data saver preference persists across channel sessions', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('channel-item').first().click()
  await expect(page.getByTestId('now-playing')).toHaveText('E2E One')
  await page.locator('.ipman-playbar__settings summary').click()
  const toggle = page.getByTestId('data-saver-toggle')
  await toggle.check()
  await expect(toggle).toBeChecked()
  expect(await page.evaluate(() => localStorage.getItem('ipman.data-saver.v1'))).toBe('true')
  await expect(page.getByTestId('now-playing')).toHaveText('E2E One')

  await page.reload()
  await page.getByTestId('channel-item').first().click()
  await expect(page.getByTestId('now-playing')).toHaveText('E2E One')
  await page.locator('.ipman-playbar__settings summary').click()
  await expect(page.getByTestId('data-saver-toggle')).toBeChecked()
})

test('offline channel selection explains the connectivity requirement', async ({ page }) => {
  await page.goto('/')
  await page.context().setOffline(true)
  await page.getByTestId('channel-item').first().click()
  await expect(page.getByTestId('livetv-error')).toContainText('You are offline')
  await page.context().setOffline(false)
})

test('playlist import by file adds channels and survives reload', async ({ page }) => {
  await page.goto('/')
  const m3u = '#EXTM3U\n#EXTINF:-1 tvg-id="imp.one" group-title="Imported",Imported One\nhttp://127.0.0.1:4173/e2e/hls/index.m3u8\n'
  await page.getByTestId('playlist-file-input').setInputFiles({
    name: 'test.m3u',
    mimeType: 'audio/x-mpegurl',
    buffer: Buffer.from(m3u),
  })
  await expect(page.getByTestId('playlist-list')).toContainText('test.m3u')
  await expect(page.getByTestId('channel-item')).toHaveCount(3)
  await page.reload()
  await expect(page.getByTestId('playlist-list')).toContainText('test.m3u')
  await expect(page.getByTestId('channel-item')).toHaveCount(3)
})

test('playlist import rejects invalid content with a clear error', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('playlist-file-input').setInputFiles({
    name: 'bad.m3u',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a playlist'),
  })
  await expect(page.getByTestId('playlist-import-error')).toContainText('not an M3U playlist')
})

test('Cinema tab renders', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('tab-cinema').click()
  await expect(page.getByTestId('cinemaos')).toBeVisible()
  await expect(page.getByTestId('cinemaos-no-key')).toBeVisible()
})
