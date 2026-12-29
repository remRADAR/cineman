import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, finding } from './core.mjs'

function read(root, path) {
  return readFileSync(join(root, path), 'utf8')
}

export function verifyRoutes({ root, contract }) {
  const findings = []
  const ids = contract.routes.map((route) => route.id)
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index)
  for (const id of new Set(duplicates)) findings.push(finding('HIGH', 'routes', 'ROUTE_DUPLICATE', `Duplicate route contract ID: ${id}`))
  for (const route of contract.routes) {
    const source = read(root, route.source)
    if (!source.includes(route.symbol)) findings.push(finding('HIGH', 'routes', 'ROUTE_MISSING', `Route contract symbol is missing: ${route.id} (${route.symbol})`, { file: route.source }))
  }
  for (const web of contract.web ?? []) {
    const source = read(root, web.source)
    if (!source.includes(web.marker)) findings.push(finding('HIGH', 'routes', 'WEB_ROUTE_MISSING', `Web navigation contract is missing: ${web.id}`, { file: web.source }))
  }
  const manifest = read(root, 'androidApp/src/main/AndroidManifest.xml')
  for (const scheme of contract.androidDeepLinkSchemes ?? []) {
    if (!manifest.includes(`android:scheme="${scheme}"`)) findings.push(finding('HIGH', 'routes', 'DEEP_LINK_MISSING', `Android deep-link scheme is missing: ${scheme}`, { file: 'androidApp/src/main/AndroidManifest.xml' }))
  }
  const checks = [check('route-contracts', findings.length === 0 ? 'passed' : 'failed', {
    routeCount: contract.routes.length,
    webCount: contract.web?.length ?? 0,
    deepLinkSchemes: contract.androidDeepLinkSchemes ?? [],
  })]
  if (contract.webUrlRouter?.status === 'not_on_main') {
    checks.push(check('web-url-router', 'inconclusive', {
      reason: 'URL deep links are not implemented on current main; open PR #16 must not be treated as merged behavior.',
      reference: contract.webUrlRouter.reference,
    }))
  }
  return { checks, findings }
}
