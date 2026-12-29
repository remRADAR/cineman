export const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFORMATIONAL']

export function finding(severity, module, code, message, details = {}) {
  if (!SEVERITIES.includes(severity)) throw new Error(`Unknown severity: ${severity}`)
  return { severity, module, code, message, ...details }
}

export function check(id, status, details = {}) {
  if (!['passed', 'failed', 'blocked', 'inconclusive', 'not_run'].includes(status)) {
    throw new Error(`Unknown check status: ${status}`)
  }
  return { ...details, id, status }
}

export function classifyFailure(log = '') {
  const text = String(log)
  const has = (pattern) => pattern.test(text)
  if (has(/AssertionError|expected:<|tests? completed,? \d+ failed|FAILED\s*$/m)) {
    return { category: 'test_failure', severity: 'HIGH', explanation: 'A deterministic application or regression test failed.' }
  }
  if (has(/INSTALL_FAILED_NO_MATCHING_ABIS|PackageManagerInternal\.freeStorage|emulator.*(?:boot|install)|\/dev\/kvm|TCG doesn't support/i)) {
    return { category: 'emulator_limitation', severity: 'MEDIUM', explanation: 'The hosted emulator could not install or run the package; this is not proof of an application defect.' }
  }
  if (has(/OutOfMemoryError|Java heap space|cgroup.*(?:killed|OOM)|Killed\s*$/im)) {
    return { category: 'memory_exhaustion', severity: 'HIGH', explanation: 'The build or test process exhausted memory.' }
  }
  if (has(/No space left on device|disk full|DiskFull/i)) {
    return { category: 'disk_exhaustion', severity: 'HIGH', explanation: 'The runner ran out of disk space.' }
  }
  if (has(/Could not resolve host|UnknownHostException|Connect timed out|SSLHandshakeException|Network is unreachable/i)) {
    return { category: 'network_failure', severity: 'MEDIUM', explanation: 'A network or DNS operation failed.' }
  }
  if (has(/Could not find PkgConfig|Could not resolve dependency|Could not download|Dependency resolution failed|pkg-config/i)) {
    return { category: 'dependency_failure', severity: 'MEDIUM', explanation: 'A native or Gradle dependency could not be resolved.' }
  }
  if (has(/variant HTTP \d+|first media segment HTTP|source HTTP \d+|provider.*(?:unavailable|failed|timeout)|restream smoke test/i)) {
    return { category: 'external_provider_failure', severity: 'MEDIUM', explanation: 'An external provider or stream probe failed; keep it separate from application correctness.' }
  }
  if (has(/Compilation error|^e: |error: .*\.kt|error TS\d+/m)) {
    return { category: 'application_code_failure', severity: 'HIGH', explanation: 'The application did not compile.' }
  }
  if (has(/Process completed with exit code|BUILD FAILED|FAILURE: Build failed/i)) {
    return { category: 'inconclusive', severity: 'MEDIUM', explanation: 'The command failed, but the available log does not identify a safe root cause.' }
  }
  return { category: 'inconclusive', severity: 'INFORMATIONAL', explanation: 'No failure signature was found.' }
}

export function approvedException(exception, findings = []) {
  if (!exception || exception.status !== 'approved' || !exception.approvedBy || !exception.reason || !exception.evidence) return false
  return findings.some((item) => item.code === exception.findingCode && (!exception.file || item.file === exception.file))
}

export function releaseDecision(checks, findings = [], exceptions = []) {
  const blockingFindings = findings.filter((item) => {
    if (item.severity === 'CRITICAL') return true
    if (item.severity !== 'HIGH') return false
    return !exceptions.some((exception) => approvedException(exception, [item]))
  })
  const notReadyChecks = checks.filter((item) => item.status !== 'passed')
  const ready = blockingFindings.length === 0 && notReadyChecks.length === 0
  return {
    ready,
    status: ready ? 'ready' : 'not_ready',
    blockingFindings: blockingFindings.map((item) => item.code),
    incompleteChecks: notReadyChecks.map((item) => ({ id: item.id, status: item.status })),
  }
}

export function summarize(checks, findings) {
  return {
    checks: {
      passed: checks.filter((item) => item.status === 'passed').length,
      failed: checks.filter((item) => item.status === 'failed').length,
      blocked: checks.filter((item) => item.status === 'blocked').length,
      inconclusive: checks.filter((item) => item.status === 'inconclusive').length,
      notRun: checks.filter((item) => item.status === 'not_run').length,
    },
    findings: SEVERITIES.reduce((result, severity) => {
      result[severity] = findings.filter((item) => item.severity === severity).length
      return result
    }, {}),
  }
}
