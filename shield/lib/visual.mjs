import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, finding } from './core.mjs'

export function verifyVisualBaseline({ root, manifest }) {
  const findings = []
  const missing = []
  const modified = []
  for (const name of manifest.screenshots ?? []) {
    const path = join(root, 'shield/visual/baseline', name)
    if (!existsSync(path)) {
      missing.push(name)
      continue
    }
    const checksum = createHash('sha256').update(readFileSync(path)).digest('hex')
    if (manifest.checksums?.[name] && manifest.checksums[name] !== checksum) modified.push(name)
  }
  for (const name of missing) findings.push(finding('HIGH', 'visual', 'SCREENSHOT_MISSING', `Approved screenshot is missing: ${name}`, { file: `shield/visual/baseline/${name}` }))
  for (const name of modified) findings.push(finding('HIGH', 'visual', 'SCREENSHOT_CHANGED', `Screenshot checksum changed without an approved baseline update: ${name}`, { file: `shield/visual/baseline/${name}` }))
  const approval = manifest.approval?.status ?? 'unknown'
  return {
    findings,
    checks: [
      check('visual-assets', findings.length === 0 ? 'passed' : 'failed', { missing, modified }),
      check('visual-baseline-approval', approval === 'approved' ? 'passed' : 'blocked', { approvalStatus: approval }),
    ],
  }
}
