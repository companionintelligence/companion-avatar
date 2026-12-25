// Inspect the artifact without echoing addresses, tokens or any matching snippets.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const address = /^https:\/\/[a-f0-9]{32}@o\d+\.ingest(?:\.(?:us|de))?\.sentry\.io\/[1-9]\d*$/
export function verifyReports(dir, expected = '') {
  if (expected && (!address.test(expected) || expected.trim() !== expected)) throw Error('Invalid XR project address')
  let found = false
  let fixedCodes = false
  let scripts = 0
  for (const file of readdirSync(dir, { recursive: true })) {
    if (!/\.(?:m?js|json|html|map)$/i.test(file)) continue
    const source = readFileSync(join(dir, file), 'utf8')
    if (/captureException|sentry\.javascript\.react|sntrys_|sntryu_/i.test(source)) throw Error('Unexpected SDK or credentials')
    if (/\.m?js$/i.test(file)) {
      scripts++
      if (expected && source.includes(expected)) found = true
      if (source.includes('avatar.xr.errors.') && source.includes('unhandled_rejection')) fixedCodes = true
    }
    // Remove only a complete, quoted reference to the selected public project.
    const rest = expected ? source.replaceAll(JSON.stringify(expected), '""')
      .replaceAll(`'${expected}'`, "''") : source
    if (/ingest(?:\.[a-z]+)?\.sentry\.io/i.test(rest)) throw Error('Unexpected XR project in artifact')
  }
  if (!scripts || (expected && (!found || !fixedCodes))) throw Error('Missing scripts, project or error-code handler')
  return { scripts, reporting: expected ? 'opt-in' : 'unconfigured' }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(verifyReports(process.argv[2] || 'apps/web/dist', process.env.VITE_XR_SENTRY_DSN))
}
