import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyFailure, finding, releaseDecision } from '../lib/core.mjs'

test('classifies deterministic regression failures before provider failures', () => {
  assert.equal(classifyFailure('PlaybackRecoveryTest FAILED expected:<SEGMENT_ERROR> but was:<HTTP_404>').category, 'test_failure')
})

test('classifies emulator and resource failures independently', () => {
  assert.equal(classifyFailure('PackageManagerInternal.freeStorage null object reference').category, 'emulator_limitation')
  assert.equal(classifyFailure('Java heap space: OutOfMemoryError').category, 'memory_exhaustion')
  assert.equal(classifyFailure('Could not find PkgConfig').category, 'dependency_failure')
  assert.equal(classifyFailure('variant HTTP 404').category, 'external_provider_failure')
})

test('critical and unapproved high findings block release readiness', () => {
  const checks = [{ id: 'web', status: 'passed' }]
  const critical = finding('CRITICAL', 'security', 'SECRET_TEST', 'secret')
  assert.equal(releaseDecision(checks, [critical]).ready, false)
  const high = finding('HIGH', 'security', 'HIGH_TEST', 'high')
  assert.equal(releaseDecision(checks, [high]).ready, false)
  const approved = releaseDecision(checks, [high], [{ findingCode: 'HIGH_TEST', status: 'approved', approvedBy: 'owner', reason: 'reviewed', evidence: 'PR review' }])
  assert.equal(approved.ready, true)
})

test('blocked checks never count as ready', () => {
  const result = releaseDecision([{ id: 'android-tv', status: 'blocked' }], [])
  assert.equal(result.ready, false)
  assert.deepEqual(result.incompleteChecks, [{ id: 'android-tv', status: 'blocked' }])
})

test('exceptions require approval evidence and match the finding location', () => {
  const high = finding('HIGH', 'security', 'HIGH_TEST', 'high', { file: 'a.kt' })
  const pending = releaseDecision([{ id: 'security', status: 'failed' }], [high], [{ findingCode: 'HIGH_TEST', status: 'pending-human-review' }])
  assert.equal(pending.ready, false)
  const wrongFile = releaseDecision([{ id: 'security', status: 'passed' }], [high], [{ findingCode: 'HIGH_TEST', file: 'b.kt', status: 'approved', approvedBy: 'owner', reason: 'reviewed', evidence: 'PR review' }])
  assert.equal(wrongFile.ready, false)
  const approved = releaseDecision([{ id: 'security', status: 'passed' }], [high], [{ findingCode: 'HIGH_TEST', file: 'a.kt', status: 'approved', approvedBy: 'owner', reason: 'reviewed', evidence: 'PR review' }])
  assert.equal(approved.ready, true)
})
