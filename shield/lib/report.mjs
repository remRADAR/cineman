import { releaseDecision, summarize } from './core.mjs'

export function createReport({ generatedAt = new Date().toISOString(), modules = [], checks = [], findings = [], exceptions = [], baselines = {} }) {
  const gate = releaseDecision(checks, findings, exceptions)
  return {
    schemaVersion: 1,
    system: 'CINEMAN SHIELD',
    generatedAt,
    status: gate.status,
    releaseGate: gate,
    summary: summarize(checks, findings),
    modules,
    checks,
    findings,
    baselines,
    exceptions,
  }
}

export function renderMarkdown(report) {
  const lines = [
    '# CINEMAN SHIELD status',
    '',
    `Generated: ${report.generatedAt}`,
    `Release gate: **${report.status}**`,
    '',
    '## Checks',
    '',
    '| Check | Status |',
    '|---|---|',
    ...report.checks.map((item) => `| ${item.id} | ${item.status} |`),
    '',
    '## Findings',
    '',
    '| Severity | Module | Code | Message |',
    '|---|---|---|---|',
    ...report.findings.map((item) => `| ${item.severity} | ${item.module} | ${item.code} | ${item.message.replaceAll('|', '\\|')} |`),
    '',
    '## Baselines',
    '',
    ...Object.entries(report.baselines).map(([name, value]) => `- ${name}: ${value.status ?? 'unknown'}`),
    '',
    'Blocked or inconclusive checks are never counted as passed. External provider probes are reported separately from deterministic application tests.',
    '',
  ]
  return lines.join('\n')
}

export function annotations(report) {
  return report.findings
    .filter((item) => ['CRITICAL', 'HIGH', 'MEDIUM'].includes(item.severity))
    .map((item) => {
      const level = item.severity === 'CRITICAL' || item.severity === 'HIGH' ? 'error' : 'warning'
      const location = item.file ? ` file=${item.file}${item.line ? `,line=${item.line}` : ''}` : ''
      return `::${level}${location}::${item.module}/${item.code}: ${item.message}`
    })
}
