import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, finding } from './core.mjs'

export function dependencyInventory(root) {
  const components = []
  const lock = JSON.parse(readFileSync(join(root, 'web/package-lock.json'), 'utf8'))
  for (const [path, pkg] of Object.entries(lock.packages ?? {})) {
    if (!path || !pkg.name || !pkg.version) continue
    components.push({ type: 'npm', name: pkg.name, version: pkg.version, path, integrity: pkg.integrity ?? null })
  }
  const catalog = readFileSync(join(root, 'gradle/libs.versions.toml'), 'utf8')
  for (const match of catalog.matchAll(/^([A-Za-z0-9_.-]+)\s*=\s*"([^"]+)"/gm)) {
    if (/version|name|group|ref|url|uri|path/i.test(match[1])) continue
    components.push({ type: 'gradle-catalog', name: match[1], version: match[2] })
  }
  return {
    schemaVersion: 1,
    generatedBy: 'shield/lib/dependencies.mjs',
    components: components.sort((a, b) => `${a.type}:${a.name}:${a.version}`.localeCompare(`${b.type}:${b.name}:${b.version}`)),
  }
}

export function npmAuditResults(root, audit) {
  const vulnerabilities = Object.values(audit?.vulnerabilities ?? {})
  const findings = vulnerabilities.map((item) => {
    const severity = String(item.severity ?? 'info').toUpperCase()
    const mapped = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(severity) ? severity : 'INFORMATIONAL'
    return finding(mapped, 'security', `NPM_AUDIT_${severity}`, `npm audit reports ${item.name ?? 'dependency'} ${item.range ?? ''}`.trim(), {
      dependency: item.name,
      severity: mapped,
    })
  })
  const blocking = findings.filter((item) => ['CRITICAL', 'HIGH'].includes(item.severity)).length
  return {
    findings,
    checks: [check('dependency-vulnerabilities', blocking === 0 ? 'passed' : 'failed', { vulnerabilities: vulnerabilities.length, blocking })],
  }
}
