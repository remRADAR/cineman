import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.js'

const originalFetch = globalThis.fetch
const serviceKey = `test-${'x'.repeat(32)}`
const env = {
  NATIVE_PROVIDER_SERVICE_URL: 'https://service.example',
  NATIVE_PROVIDER_SERVICE_API_KEY: serviceKey,
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

test.afterEach(() => {
  globalThis.fetch = originalFetch
})

test('native streams use the authenticated JVM /v1/streams contract and preserve metadata', async () => {
  let request
  globalThis.fetch = async (input, init) => {
    request = { url: String(input), init }
    return jsonResponse({ groups: [{ providerId: 'cinemaos-example', streams: [{ title: 'Example', url: 'https://media.example/video.m3u8', headers: { Referer: 'https://provider.example/' }, subtitles: [{ url: 'https://media.example/subtitles.vtt', language: 'en' }] }] }] })
  }
  const response = await worker.fetch(new Request('https://gateway.example/v1/native/streams?tmdbId=550&type=movie'), env)
  assert.equal(response.status, 200)
  assert.equal(request.url, 'https://service.example/v1/streams?tmdbId=550&type=movie')
  assert.equal(request.init.headers.Authorization, `Bearer ${serviceKey}`)
  const payload = await response.json()
  assert.equal(payload.groups[0].streams[0].headers.Referer, 'https://provider.example/')
  assert.equal(payload.groups[0].streams[0].subtitles[0].language, 'en')
})

test('native providers use the JVM registry endpoint', async () => {
  let requestedUrl
  globalThis.fetch = async (input) => {
    requestedUrl = String(input)
    return jsonResponse({ providers: [{ id: 'cinemaos-example', name: 'Example', budgetMs: 1000 }] })
  }
  const response = await worker.fetch(new Request('https://gateway.example/v1/native/providers'), env)
  assert.equal(response.status, 200)
  assert.equal(requestedUrl, 'https://service.example/v1/providers')
  assert.equal((await response.json()).providers.length, 1)
})

test('untrusted origins are rejected before provider access', async () => {
  let called = false
  globalThis.fetch = async () => { called = true; return jsonResponse({}) }
  const response = await worker.fetch(new Request('https://gateway.example/health', { headers: { Origin: 'https://untrusted.example' } }), env)
  assert.equal(response.status, 403)
  assert.equal(called, false)
})

test('missing native service configuration is reported as unavailable', async () => {
  const response = await worker.fetch(new Request('https://gateway.example/v1/native/streams?tmdbId=550&type=movie'), {})
  assert.equal(response.status, 503)
  assert.match((await response.json()).error, /not configured/)
})
