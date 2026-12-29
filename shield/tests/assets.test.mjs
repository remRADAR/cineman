import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { baselineDocument, inventoryAssets, verifyAssets } from '../lib/assets.mjs'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'shield-assets-'))
  mkdirSync(join(root, 'web/public/branding'), { recursive: true })
  writeFileSync(join(root, 'web/public/branding/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>\n')
  const config = { protectedAssetDirectories: ['web/public/branding'] }
  const baseline = baselineDocument(root, config.protectedAssetDirectories, 'source-commit')
  return { root, config, baseline }
}

test('inventories and verifies unchanged protected assets', () => {
  const { root, config, baseline } = fixture()
  assert.equal(inventoryAssets(root, config.protectedAssetDirectories).length, 1)
  const result = verifyAssets({ root, config, baseline })
  assert.equal(result.checks[0].status, 'passed')
  assert.equal(result.checks[1].status, 'blocked')
})

test('detects modified, missing and uninventoried assets', () => {
  const { root, config, baseline } = fixture()
  writeFileSync(join(root, 'web/public/branding/logo.svg'), '<svg>changed</svg>\n')
  writeFileSync(join(root, 'web/public/branding/new.svg'), '<svg/>\n')
  const result = verifyAssets({ root, config, baseline })
  assert.equal(result.checks[0].status, 'failed')
  assert.deepEqual(result.checks[0].modified, ['web/public/branding/logo.svg'])
  assert.equal(result.findings.some((item) => item.code === 'ASSET_CHANGED'), true)
  assert.equal(result.findings.some((item) => item.code === 'ASSET_UNINVENTORIED'), true)
})
