import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { check, finding } from './core.mjs'

const ASSET_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.xml', '.ttf', '.otf', '.woff', '.woff2'])

function walk(root, directory, output) {
  if (!existsSync(directory)) return
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) walk(root, path, output)
    else if (entry.isFile() && ASSET_EXTENSIONS.has(entry.name.slice(entry.name.lastIndexOf('.')))) {
      const bytes = readFileSync(path)
      output.push({
        path: relative(root, path).split(sep).join('/'),
        sha256: createHash('sha256').update(bytes).digest('hex'),
        bytes: bytes.byteLength,
      })
    }
  }
}

export function inventoryAssets(root, directories) {
  const entries = []
  for (const directory of directories) walk(root, resolve(root, directory), entries)
  return entries.sort((a, b) => a.path.localeCompare(b.path))
}

export function verifyAssets({ root, config, baseline }) {
  const expected = new Map((baseline.assets ?? []).map((item) => [item.path, item]))
  const actual = new Map(inventoryAssets(root, config.protectedAssetDirectories).map((item) => [item.path, item]))
  const missing = [...expected.keys()].filter((path) => !actual.has(path))
  const modified = [...expected.keys()].filter((path) => actual.has(path) && actual.get(path).sha256 !== expected.get(path).sha256)
  const unexpected = [...actual.keys()].filter((path) => !expected.has(path))
  const findings = []
  for (const path of missing) findings.push(finding('HIGH', 'assets', 'ASSET_MISSING', `Protected asset is missing: ${path}`, { file: path }))
  for (const path of modified) findings.push(finding('HIGH', 'assets', 'ASSET_CHANGED', `Protected asset checksum changed: ${path}`, { file: path }))
  for (const path of unexpected) findings.push(finding('MEDIUM', 'assets', 'ASSET_UNINVENTORIED', `New protected asset requires baseline review: ${path}`, { file: path }))
  const integrityPassed = findings.length === 0
  const approval = baseline.approval?.status ?? 'unknown'
  const checks = [
    check('asset-integrity', integrityPassed ? 'passed' : 'failed', { missing, modified, unexpected, assetCount: actual.size }),
    check('asset-baseline-approval', approval === 'approved' ? 'passed' : 'blocked', {
      approvalStatus: approval,
      reason: approval === 'approved' ? undefined : 'Human approval is required before this asset baseline can satisfy the release gate.',
    }),
  ]
  return { checks, findings, assetCount: actual.size, baselineApproval: approval }
}

export function baselineDocument(root, directories, sourceCommit) {
  return {
    schemaVersion: 1,
    sourceCommit,
    approval: {
      status: 'pending-human-review',
      reason: 'Initial inventory captured from the canonical source commit. Review this PR before approving any baseline update.',
      evidence: `Generated from ${sourceCommit}; no automatic approval is granted.`,
    },
    assets: inventoryAssets(root, directories),
  }
}
