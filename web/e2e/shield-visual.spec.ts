import { test, expect, type Page } from '@playwright/test'

const SNAPSHOT = {
  version: 1,
  lastUpdated: 0,
  totalChannels: 2,
  verifiedLiveCount: 2,
  offlineCount: 0,
  verifiedLiveChannelIds: ['shield-one', 'shield-two'],
  offlineChannelIds: [],
  channels: [
    { id: 'shield-one', name: 'Shield One', group: 'News', url: '/e2e/hls/index.m3u8', logo: null, quality: 'HD', country: 'United States', language: 'English', featured: true, description: 'Deterministic Shield fixture', backdrop: null, website: null, network: null },
    { id: 'shield-two', name: 'Shield Two', group: 'Sports', url: '/e2e/hls/index.m3u8', logo: null, quality: 'HD', country: 'United States', language: 'English', featured: false, description: null, backdrop: null, website: null, network: null },
  ],
}

async function stubCatalogue(page: Page) {
  await page.route('**/channels-snapshot.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SNAPSHOT) }))
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.clear())
  await stubCatalogue(page)
})

test('Live TV desktop visual contract', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('.cinema-preloader', { state: 'hidden' })
  await expect(page.getByTestId('channel-list')).toBeVisible()
  await expect(page).toHaveScreenshot('live-tv-desktop.png', { fullPage: true, animations: 'disabled' })
})

test('Live TV mobile visual contract', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.waitForSelector('.cinema-preloader', { state: 'hidden' })
  await expect(page.getByTestId('channel-list')).toBeVisible()
  await expect(page).toHaveScreenshot('live-tv-mobile.png', { fullPage: true, animations: 'disabled' })
})

test('Cinema no-key visual contract', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('.cinema-preloader', { state: 'hidden' })
  await page.getByTestId('tab-cinema').click()
  await expect(page.getByTestId('cinemaos-no-key')).toBeVisible()
  await expect(page).toHaveScreenshot('cinema-no-key.png', { fullPage: true, animations: 'disabled' })
})

test('Live TV player visual contract', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('.cinema-preloader', { state: 'hidden' })
  await page.getByTestId('channel-item').first().click()
  await expect(page.getByTestId('now-playing')).toHaveText('Shield One')
  const video = page.locator('video')
  await page.waitForFunction(() => {
    const element = document.querySelector('video')
    return Boolean(element && element.readyState >= 2)
  })
  await video.evaluate((element) => {
    element.pause()
    element.currentTime = 0
  })
  await expect(page.locator('.player-wrap')).toHaveScreenshot('live-tv-player.png', { animations: 'disabled' })
})
