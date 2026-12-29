import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateReleaseGate } from '../lib/release-gate-core.mjs'
import { dependencyInventory, npmAuditResults } from '../lib/dependencies.mjs'

const workflows = [
  'CINEMAN Shield',
  'iPMan Web Build',
  'iPMAN Android Native Validation',
  'iPMAN Live TV Native Validation',
  'Android TV Package Contract and iPMan Restream Validation',
  'Native provider service',
]
const successfulRuns = workflows.map((workflowName) => ({ workflowName, status: 'completed', conclusion: 'success', url: `https://example.test/${workflowName}` }))
const staticReport = { findings: [], checks: [{ id: 'asset-integrity', status: 'passed' }, { id: 'route-contracts', status: 'passed' }, { id: 'security-static', status: 'passed' }], baselines: {} }

test('release gate is ready only when every required workflow passes', () => {
  const ready = evaluateReleaseGate({ runs: successfulRuns, staticReport })
  assert.equal(ready.releaseGate.ready, true)
  const missing = evaluateReleaseGate({ runs: successfulRuns.slice(1), staticReport })
  assert.equal(missing.releaseGate.ready, false)
  assert.equal(missing.releaseGate.incompleteChecks.some((item) => item.status === 'blocked'), true)
})

test('dependency inventory and audit results remain machine readable', () => {
  const inventory = dependencyInventory(process.cwd())
  assert.equal(inventory.components.length > 0, true)
  const audit = npmAuditResults(process.cwd(), { vulnerabilities: { example: { name: 'example', severity: 'high', range: '1.0.0' } } })
  assert.equal(audit.checks[0].status, 'failed')
  assert.equal(audit.findings[0].severity, 'HIGH')
})

test('release gate retains static baseline and route checks', () => {
  const report = evaluateReleaseGate({
    runs: successfulRuns,
    staticReport: {
      ...staticReport,
      checks: [...staticReport.checks, { id: 'visual-baseline-approval', status: 'blocked' }],
    },
  })
  assert.equal(report.releaseGate.ready, false)
  assert.equal(report.releaseGate.incompleteChecks.some((item) => item.id === 'visual-baseline-approval' && item.status === 'blocked'), true)
  assert.equal(report.releaseGate.incompleteChecks.some((item) => item.id === 'playback'), false)
})
