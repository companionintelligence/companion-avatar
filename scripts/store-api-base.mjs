#!/usr/bin/env node
/**
 * store-api-base.mjs: checks the proxy address a store build is given as VITE_API_BASE.
 *
 *   node scripts/store-api-base.mjs https://avatar-api.example.com
 *
 * The address must be public HTTPS, because every user of the store app reaches it and the app
 * carries it. The proxy must also answer the CORS preflight of both mobile shells, or the app cannot
 * reach it: `capacitor://localhost` (iOS, which the proxy allows only when APP_ALLOWED_ORIGINS names
 * it) and `https://localhost` (Android, allowed by default). Run by .github/workflows/mobile-release.yml.
 *
 * Exit 0: fine. 1: a preflight was refused. 2: the address cannot be used or did not answer.
 */
import { realpathSync } from 'node:fs'
import { isIP } from 'node:net'
import { fileURLToPath } from 'node:url'

export const MOBILE_ORIGINS = ['capacitor://localhost', 'https://localhost']

/** Names that only resolve on someone's own machine or network. */
const PRIVATE_SUFFIXES = ['.localhost', '.local', '.lan', '.internal', '.home.arpa', '.ts.net', '.test', '.invalid']

/** The address without a trailing slash, or an Error saying why a store build cannot use it. */
export function normalizeApiBase(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('not an absolute URL')
  }
  if (url.protocol !== 'https:') throw new Error('it must use https')
  if (url.username || url.password) throw new Error('it must not carry a user name or password')
  if (url.search || url.hash) throw new Error('it must not carry a query or fragment')
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (isIP(host)) throw new Error('it must be a public host name, not an IP address')
  if (!host.includes('.') || PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    throw new Error('it must be a public host name')
  }
  return url.href.replace(/\/+$/, '')
}

/** Whether a preflight answer lets a page of `origin` call the proxy. */
export function allows(status, allowOrigin, origin) {
  return status >= 200 && status < 300 && (allowOrigin === origin || allowOrigin === '*')
}

export async function preflight(base, origin, fetchImpl = fetch) {
  const response = await fetchImpl(`${base}/api/chat`, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000)
  })
  return { origin, status: response.status, allowed: allows(response.status, response.headers.get('access-control-allow-origin'), origin) }
}

export async function main(value, fetchImpl = fetch, log = console.log) {
  let base
  try {
    base = normalizeApiBase(value ?? '')
  } catch (error) {
    log(`store-api-base: ${error.message}.`)
    return 2
  }
  let code = 0
  for (const origin of MOBILE_ORIGINS) {
    try {
      const result = await preflight(base, origin, fetchImpl)
      log(`${result.allowed ? 'ok ' : 'NO '} preflight from ${origin}: HTTP ${result.status}`)
      if (!result.allowed) code = Math.max(code, 1)
    } catch (error) {
      log(`NO  preflight from ${origin}: no answer (${error.name})`)
      code = 2
    }
  }
  if (code === 1) log('The proxy must list capacitor://localhost in APP_ALLOWED_ORIGINS (docs/PUBLISHING.md).')
  return code
}

// Compared by real path, so a run through a symlinked folder still runs (and still fails).
function runDirectly() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (runDirectly()) {
  process.exitCode = await main(process.argv[2])
}
