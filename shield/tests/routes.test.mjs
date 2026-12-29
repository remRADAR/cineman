import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verifyRoutes } from '../lib/routes.mjs'

const root = process.cwd()
const contract = JSON.parse(readFileSync('shield/routes/route-contract.json', 'utf8'))

test('current source satisfies the derived route contract', () => {
  const result = verifyRoutes({ root, contract })
  assert.equal(result.checks[0].status, 'passed')
  assert.equal(result.findings.length, 0)
})

test('duplicate and missing route contracts are rejected', () => {
  const broken = structuredClone(contract)
  broken.routes.push(structuredClone(broken.routes[0]))
  broken.routes[1].symbol = 'not_a_real_route'
  const result = verifyRoutes({ root, contract: broken })
  assert.equal(result.checks[0].status, 'failed')
  assert.equal(result.findings.some((item) => item.code === 'ROUTE_DUPLICATE'), true)
  assert.equal(result.findings.some((item) => item.code === 'ROUTE_MISSING'), true)
})
