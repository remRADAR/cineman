#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { verifyVisualBaseline } from '../lib/visual.mjs'

const [command, ...args] = process.argv.slice(2)
const root = resolve(process.cwd())
const path = join(root, 'shield/visual/baseline/manifest.json')
const value = (name) => args[args.indexOf(name) + 1]
const manifest = JSON.parse(readFileSync(path, 'utf8'))

if (command === 'verify') {
  const result = verifyVisualBaseline({ root, manifest })
  console.log(JSON.stringify(result, null, 2))
  if (result.checks.some((item) => item.status === 'failed')) process.exitCode = 1
} else if (command === 'approve') {
  const approvedBy = value('--approved-by')
  const reason = value('--reason')
  const evidence = value('--evidence')
  if (!approvedBy || !reason || !evidence) throw new Error('--approved-by, --reason and --evidence are required')
  manifest.approval = { status: 'approved', approvedBy, reason, evidence, approvedAt: new Date().toISOString() }
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log('Visual baseline approval recorded for human review.')
} else {
  throw new Error('Usage: baseline.mjs verify|approve')
}
