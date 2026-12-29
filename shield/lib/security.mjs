import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, finding } from './core.mjs'

const SECRET_RULES = [
  { id: 'private-key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, severity: 'CRITICAL' },
  { id: 'credential-url', pattern: /https?:\/\/[^\s/:@]+:[^\s/@]+@[^\s/]+/i, severity: 'CRITICAL' },
  { id: 'github-token', pattern: /\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}\b/, severity: 'CRITICAL' },
  { id: 'aws-access-key', pattern: /\bAKIA[0-9A-Z]{16}\b/, severity: 'CRITICAL' },
  { id: 'assigned-secret', pattern: /(?:api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["'][A-Za-z0-9_\-]{20,}["']/i, severity: 'HIGH' },
]

function likelyTestValue(line, rule) {
  if (rule.id === 'credential-url') return /localhost|127\.0\.0\.1|example\.(?:com|test)|\.test\b|@host\b|user:pass@/i.test(line)
  if (rule.id === 'assigned-secret') return !/AIza/i.test(line) && /test|dummy|example|fake|\bci\b/i.test(line)
  return false
}

function trackedFiles(root) {
  return execFileSync('git', ['-C', root, 'ls-files'], { encoding: 'utf8' })
    .split('\n').filter(Boolean)
}

export function scanSecrets(root, allowlist = []) {
  const allowed = new Set(allowlist)
  const findings = []
  for (const path of trackedFiles(root)) {
    if (allowed.has(path) || path.endsWith('.png') || path.endsWith('.jpg') || path.endsWith('.jpeg') || path.endsWith('.gif') || path.endsWith('.webp') || path.endsWith('.pdf') || path.endsWith('.aar') || path.endsWith('.so')) continue
    let text
    try { text = readFileSync(join(root, path), 'utf8') } catch { continue }
    if (text.includes('\0')) continue
    const lines = text.split('\n')
    lines.forEach((line, index) => {
      for (const rule of SECRET_RULES) {
        if (rule.pattern.test(line) && !likelyTestValue(line, rule)) {
          findings.push(finding(rule.severity, 'security', `SECRET_${rule.id.toUpperCase()}`, `Potential secret material detected by rule ${rule.id}.`, { file: path, line: index + 1 }))
        }
      }
    })
  }
  return findings
}

export function scanAndroid(root) {
  const path = 'androidApp/src/main/AndroidManifest.xml'
  const manifest = readFileSync(join(root, path), 'utf8')
  const findings = []
  if (/android:usesCleartextTraffic="true"/.test(manifest)) {
    findings.push(finding('HIGH', 'security', 'ANDROID_CLEARTEXT_ENABLED', 'Android cleartext traffic is enabled; review the network security policy and remove it unless a documented exception is approved.', { file: path }))
  }
  const exported = [
    ...manifest.matchAll(/<activity\s[^>]*android:exported="true"[^>]*>/gs),
    ...manifest.matchAll(/<(?:service|receiver|provider)\s[^>]*android:exported="true"[^>]*>/gs),
  ].map((match) => match[0])
  for (const component of exported) {
    const name = component.match(/android:name="([^"]+)"/)?.[1] ?? 'unknown'
    const launcherAlias = name.includes('.launcher.AppIcon')
    if (!name.endsWith('MainActivity') && !name.endsWith('LinkActivity') && !launcherAlias) {
      findings.push(finding('HIGH', 'security', 'ANDROID_EXPORTED_COMPONENT', `Unexpected exported Android component: ${name}`, { file: path }))
    }
  }
  return findings
}

export function scanWorkflows(root) {
  const path = '.github/workflows'
  const files = execFileSync('git', ['-C', root, 'ls-files', path], { encoding: 'utf8' }).split('\n').filter(Boolean)
  const findings = []
  for (const file of files) {
    const text = readFileSync(join(root, file), 'utf8')
    if (/pull_request_target/.test(text)) findings.push(finding('HIGH', 'security', 'WORKFLOW_PULL_REQUEST_TARGET', `Workflow uses pull_request_target and needs explicit trust review.`, { file }))
    if (/permissions:\s*write-all/.test(text)) findings.push(finding('HIGH', 'security', 'WORKFLOW_WRITE_ALL', `Workflow grants write-all permissions.`, { file }))
    if (/curl[^\n]*\|\s*(?:ba)?sh/.test(text)) findings.push(finding('HIGH', 'security', 'WORKFLOW_REMOTE_SCRIPT', `Workflow pipes a remote script into a shell.`, { file }))
  }
  return findings
}

export function securityChecks(findings) {
  const critical = findings.filter((item) => item.severity === 'CRITICAL').length
  const high = findings.filter((item) => item.severity === 'HIGH').length
  return [check('security-static', critical + high === 0 ? 'passed' : 'failed', { critical, high })]
}
