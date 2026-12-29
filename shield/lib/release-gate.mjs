#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { annotations, renderMarkdown } from './report.mjs'
import { evaluateReleaseGate } from './release-gate-core.mjs'

function collectRuns(repository, sha) {
  const listed = JSON.parse(execFileSync('gh', ['run', 'list', '--repo', repository, '--commit', sha, '--limit', '100', '--json', 'databaseId,workflowName,headSha,status,conclusion,url'], { encoding: 'utf8' }))
  return listed.map((run) => {
    try {
      const detailed = JSON.parse(execFileSync('gh', ['run', 'view', String(run.databaseId), '--repo', repository, '--json', 'jobs'], { encoding: 'utf8' }))
      return { ...run, jobs: detailed.jobs ?? [] }
    } catch {
      return run
    }
  })
}

const args = process.argv.slice(2)
const value = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : fallback
}
const staticReportPath = value('--static-report', 'shield/reports/status.json')
const staticReport = JSON.parse(readFileSync(staticReportPath, 'utf8'))
const sha = value('--sha', '')
const repository = value('--repository', process.env.GITHUB_REPOSITORY ?? 'remRADAR/cineman')
const runs = sha ? collectRuns(repository, sha) : JSON.parse(readFileSync(value('--runs', 'shield/reports/runs.json'), 'utf8'))
const report = evaluateReleaseGate({ runs, staticReport })
const output = resolve(value('--output', 'shield/reports/release-gate.json'))
const markdown = resolve(value('--markdown', 'shield/reports/release-gate.md'))
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`)
writeFileSync(markdown, renderMarkdown(report))
for (const line of annotations(report)) console.log(line)
console.log(JSON.stringify({ output, markdown, status: report.status, releaseGate: report.releaseGate }, null, 2))
if (!report.releaseGate.ready) process.exitCode = 1
