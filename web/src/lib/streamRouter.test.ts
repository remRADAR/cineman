import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpStreamValidator } from './streamRouter'
import type { StreamSource } from './types'

describe('createHttpStreamValidator', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('stops reading after the bounded probe prefix when a server ignores Range', async () => {
    let pulls = 0
    let cancelled = false
    const chunk = new TextEncoder().encode(`#EXTM3U${'x'.repeat(505)}`)
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulls += 1
          controller.enqueue(chunk)
        },
        cancel() {
          cancelled = true
        },
      },
      { highWaterMark: 0 },
    )

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(body, {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        }),
      ),
    )

    const source: StreamSource = {
      url: 'https://example.test/live.m3u8',
      headers: {},
      label: 'test source',
      isPrimary: true,
    }

    const result = await createHttpStreamValidator()(
      source,
      new AbortController().signal,
    )

    expect(result).toEqual({ kind: 'valid', format: 'hls' })
    expect(pulls).toBeLessThanOrEqual(4)
    expect(cancelled).toBe(true)
  })
})
