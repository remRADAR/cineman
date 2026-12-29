import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanAndroid, scanSecrets, scanWorkflows } from '../lib/security.mjs'

test('secret scanner reports location without returning secret material', () => {
  const root = mkdtempSync(join(tmpdir(), 'shield-security-'))
  execFileSync('git', ['init', '-q', root])
  const token = `gh${'p_'}${'A'.repeat(24)}`
  writeFileSync(join(root, 'config.txt'), `token=${token}\n`)
  execFileSync('git', ['-C', root, 'add', 'config.txt'])
  const findings = scanSecrets(root)
  assert.equal(findings.length > 0, true)
  assert.equal(findings[0].severity, 'CRITICAL')
  assert.equal(JSON.stringify(findings).includes(token), false)
})

test('Android and workflow scanners inspect current contracts', () => {
  const root = process.cwd()
  const android = scanAndroid(root)
  assert.equal(android.some((item) => item.code === 'ANDROID_CLEARTEXT_ENABLED'), true)
  assert.equal(scanWorkflows(root).some((item) => item.code === 'WORKFLOW_WRITE_ALL'), false)
})
