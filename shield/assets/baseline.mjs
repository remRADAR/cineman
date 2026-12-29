#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { baselineDocument, verifyAssets } from '../lib/assets.mjs'

const [command, ...args] = process.argv.slice(2)
const root = resolve(process.cwd())
const config = JSON.parse(readFileSync(join(root, 'shield/config/shield.config.json'), 'utf8'))
const baselinePath = join(root, config.assetBaseline)
const value = (name) => args[args.indexOf(name) + 1]

if (command === 'initialize') {
  const sourceCommit = value('--source-commit')
  if (!sourceCommit) throw new Error('--source-commit is required')
  const document = baselineDocument(root, config.protectedAssetDirectories, sourceCommit)
  writeFileSync(baselinePath, `${JSON.stringify(document, null, 2)}\n`)
  console.log(`Initialized ${document.assets.length} protected assets; approval remains pending human review.`)
} else if (command === 'verify') {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  const result = verifyAssets({ root, config, baseline })
  console.log(JSON.stringify(result, null, 2))
  if (result.checks.some((item) => item.status === 'failed')) process.exitCode = 1
} else if (command === 'approve') {
  const approvedBy = value('--approved-by')
  const reason = value('--reason')
  const evidence = value('--evidence')
  if (!approvedBy || !reason || !evidence) throw new Error('--approved-by, --reason and --evidence are required for human approval')
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  baseline.approval = { status: 'approved', approvedBy, reason, evidence, approvedAt: new Date().toISOString() }
  writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`)
  console.log('Baseline approval recorded. Review the approval evidence in the pull request.')
} else {
  throw new Error('Usage: baseline.mjs initialize|verify|approve')
}
