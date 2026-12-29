import { classifyFailure, check } from './core.mjs'
import { createReport } from './report.mjs'

export const REQUIRED_WORKFLOWS = [
  { workflow: 'CINEMAN Shield', gate: 'security' },
  { workflow: 'iPMan Web Build', gate: 'web' },
  { workflow: 'iPMAN Android Native Validation', gate: 'android' },
  { workflow: 'iPMAN Live TV Native Validation', gate: 'playback' },
  { workflow: 'Android TV Package Contract and iPMan Restream Validation', gate: 'android-tv-mobile' },
  { workflow: 'Native provider service', gate: 'provider' },
]

export function evaluateReleaseGate({ runs, staticReport }) {
  const checks = []
  const findings = [...(staticReport?.findings ?? [])]
  for (const required of REQUIRED_WORKFLOWS) {
    const run = runs.find((item) => item.workflowName === required.workflow)
    if (!run) {
      checks.push(check(required.gate, 'blocked', { reason: `Required workflow has not run for this commit: ${required.workflow}` }))
      continue
    }
    if (run.status !== 'completed') {
      checks.push(check(required.gate, 'inconclusive', { reason: `Workflow is still ${run.status}: ${required.workflow}` }))
      continue
    }
    if (run.conclusion === 'success') {
      checks.push(check(required.gate, 'passed', { run: run.url }))
      continue
    }
    const jobs = run.jobs ?? []
    const emulatorJob = jobs.find((job) => /emulator|mobile shell/i.test(job.name) && job.conclusion !== 'success')
    if (emulatorJob) {
      checks.push(check(required.gate, 'blocked', { reason: `Emulator/infrastructure job requires diagnosis: ${emulatorJob.name}` }))
    } else {
      const log = jobs.map((job) => `${job.name}\n${job.conclusion}`).join('\n')
      const classification = classifyFailure(log)
      checks.push(check(required.gate, 'failed', { reason: classification.explanation, category: classification.category }))
      findings.push({ severity: classification.severity, module: required.gate, code: `WORKFLOW_${classification.category.toUpperCase()}`, message: classification.explanation, run: run.url })
    }
  }
  const workflowOwnedChecks = new Set(['playback', 'android', 'web', 'provider'])
  for (const item of staticReport?.checks ?? []) {
    if (!workflowOwnedChecks.has(item.id)) checks.push(item)
  }
  return createReport({
    modules: REQUIRED_WORKFLOWS.map((item) => ({ id: item.gate, workflow: item.workflow })),
    checks,
    findings,
    exceptions: staticReport?.exceptions ?? [],
    baselines: staticReport?.baselines ?? {},
  })
}
