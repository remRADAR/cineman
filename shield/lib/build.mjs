import { classifyFailure, finding } from './core.mjs'

export function diagnoseBuildLog(log) {
  const classification = classifyFailure(log)
  return finding(classification.severity, 'build', classification.category, classification.explanation, {
    category: classification.category,
  })
}

export function resourceGuard({ memoryLimitBytes, diskLimitBytes }) {
  const findings = []
  if (memoryLimitBytes && memoryLimitBytes < 2_000_000_000) {
    findings.push(finding('MEDIUM', 'build', 'LOW_MEMORY_LIMIT', 'The build environment has less than 2 GB available; use bounded Gradle heaps and one worker.'))
  }
  if (diskLimitBytes && diskLimitBytes < 5_000_000_000) {
    findings.push(finding('MEDIUM', 'build', 'LOW_DISK_LIMIT', 'The build environment has less than 5 GB free; clean caches before Android builds.'))
  }
  return findings
}
