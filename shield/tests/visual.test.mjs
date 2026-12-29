import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verifyVisualBaseline } from '../lib/visual.mjs'

const root = process.cwd()
const manifest = JSON.parse(readFileSync('shield/visual/baseline/manifest.json', 'utf8'))

test('visual baseline files and checksums verify', () => {
  const result = verifyVisualBaseline({ root, manifest })
  assert.equal(result.checks[0].status, 'passed')
  assert.equal(result.checks[1].status, 'blocked')
})

test('missing screenshots block visual integrity', () => {
  const result = verifyVisualBaseline({ root, manifest: { ...manifest, screenshots: ['missing.png'] } })
  assert.equal(result.checks[0].status, 'failed')
  assert.equal(result.findings[0].code, 'SCREENSHOT_MISSING')
})
