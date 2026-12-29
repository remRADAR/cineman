import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

function loadServiceWorker() {
  const listeners = {}
  const puts = []
  const context = {
    URL,
    Set,
    Promise,
    self: {
      location: { origin: 'https://app.example' },
      addEventListener: (type, handler) => { listeners[type] = handler },
      skipWaiting: () => {},
    },
    caches: {
      match: async () => undefined,
      open: async () => ({ put: async (request, response) => { puts.push({ request, response }) } }),
      keys: async () => [],
      delete: async () => true,
    },
    fetch: async () => ({ ok: true, clone() { return { body: 'static' } } }),
  }
  vm.runInNewContext(readFileSync('web/public/sw.js', 'utf8'), context)
  return { listeners, puts }
}

function request(url, destination = '') {
  return { method: 'GET', url, destination, mode: 'cors' }
}

test('service worker never intercepts provider API or media requests', () => {
  const { listeners } = loadServiceWorker()
  for (const req of [
    request('https://app.example/v1/native/streams?tmdbId=42'),
    request('https://app.example/e2e/hls/index.m3u8'),
    request('https://app.example/media/video.mp4', 'video'),
  ]) {
    let responded = false
    listeners.fetch({ request: req, respondWith: () => { responded = true } })
    assert.equal(responded, false)
  }
})

test('service worker caches static responses', async () => {
  const { listeners, puts } = loadServiceWorker()
  let pending
  listeners.fetch({
    request: request('https://app.example/assets/app.js', 'script'),
    respondWith: (value) => { pending = value },
  })
  await pending
  assert.equal(puts.length, 1)
})
