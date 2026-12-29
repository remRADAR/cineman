#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { verifyAssets } from './assets.mjs'
import { dependencyInventory, npmAuditResults } from './dependencies.mjs'
import { resourceGuard } from './build.mjs'
import { check, finding } from './core.mjs'
import { verifyRoutes } from './routes.mjs'
import { verifyVisualBaseline } from './visual.mjs'
import { annotations, createReport, renderMarkdown } from './report.mjs'
import { scanAndroid, scanSecrets, scanWorkflows, securityChecks } from './security.mjs'

const args = process.argv.slice(2)
const value = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : fallback
}
const root = resolve(value('--root', process.cwd()))
const config = JSON.parse(readFileSync(join(root, 'shield/config/shield.config.json'), 'utf8'))
const baseline = JSON.parse(readFileSync(join(root, config.assetBaseline), 'utf8'))
const routeContract = JSON.parse(readFileSync(join(root, config.routeContract), 'utf8'))
const visualManifest = JSON.parse(readFileSync(join(root, config.visualBaseline), 'utf8'))
const exceptionsPath = join(root, config.exceptions ?? 'shield/config/exceptions.json')
const exceptions = existsSync(exceptionsPath) ? JSON.parse(readFileSync(exceptionsPath, 'utf8')) : []
if (!Array.isArray(exceptions)) throw new Error('Shield exceptions must be a JSON array.')
const modules = []
const checks = []
const findings = []

const assetResult = verifyAssets({ root, config, baseline })
checks.push(...assetResult.checks)
findings.push(...assetResult.findings)
modules.push({ id: 'assets', status: assetResult.checks[0].status, assetCount: assetResult.assetCount })

const routeResult = verifyRoutes({ root, contract: routeContract })
checks.push(...routeResult.checks)
findings.push(...routeResult.findings)
modules.push({ id: 'routes', status: routeResult.checks[0].status, routeCount: routeContract.routes.length })

const visualResult = verifyVisualBaseline({ root, manifest: visualManifest })
checks.push(...visualResult.checks)
findings.push(...visualResult.findings)
modules.push({ id: 'visual', status: visualResult.checks[0].status })

const secretFindings = scanSecrets(root, config.securityScanAllowlist ?? [])
const androidFindings = scanAndroid(root)
const workflowFindings = scanWorkflows(root)
findings.push(...secretFindings, ...androidFindings, ...workflowFindings)
const securityResult = securityChecks([...secretFindings, ...androidFindings, ...workflowFindings])
checks.push(...securityResult)
modules.push({ id: 'security', status: securityResult[0].status, findings: secretFindings.length + androidFindings.length + workflowFindings.length })

if (existsSync(join(root, 'web/package-lock.json'))) {
  const inventory = dependencyInventory(root)
  writeFileSync(join(root, 'shield/reports/sbom.json'), `${JSON.stringify(inventory, null, 2)}\n`)
  modules.push({ id: 'sbom', status: 'passed', components: inventory.components.length })
  if (!args.includes('--skip-npm-audit')) {
    const audit = spawnSync('npm', ['audit', '--omit=dev', '--json'], { cwd: join(root, 'web'), encoding: 'utf8', timeout: 90_000 })
    try {
      const parsed = JSON.parse(audit.stdout)
      const result = npmAuditResults(root, parsed)
      checks.push(...result.checks)
      findings.push(...result.findings)
      modules.push({ id: 'dependency-vulnerabilities', status: result.checks[0].status })
    } catch {
      checks.push(check('dependency-vulnerabilities', 'blocked', { reason: 'npm audit did not return JSON; network or npm availability must be checked.' }))
      modules.push({ id: 'dependency-vulnerabilities', status: 'blocked' })
    }
  }
}

const buildFindings = resourceGuard({})
findings.push(...buildFindings)
if (buildFindings.length > 0) {
  checks.push(check('build-resources', 'failed', { findings: buildFindings.length }))
}
for (const id of ['playback', 'android', 'web', 'provider']) {
  checks.push(check(id, 'not_run', { reason: 'Run the corresponding workflow or supply its result to the release gate.' }))
  modules.push({ id, status: 'not_run' })
}

const report = createReport({
  modules,
  checks,
  findings,
  exceptions,
  baselines: {
    assets: { status: baseline.approval?.status ?? 'unknown', sourceCommit: baseline.sourceCommit },
    routes: { status: 'derived-from-source', sourceCommit: routeContract.sourceCommit },
    visual: { status: visualManifest.approval?.status ?? 'unknown', sourceCommit: visualManifest.sourceCommit },
  },
})
const output = resolve(value('--output', join(root, 'shield/reports/status.json')))
const markdown = resolve(value('--markdown', join(root, 'shield/reports/status.md')))
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`)
writeFileSync(markdown, renderMarkdown(report))
for (const line of annotations(report)) console.log(line)
console.log(JSON.stringify({ output, markdown, status: report.status, summary: report.summary }, null, 2))
if (report.releaseGate.blockingFindings.length > 0 || report.releaseGate.incompleteChecks.some((item) => item.status === 'failed')) process.exitCode = 1
