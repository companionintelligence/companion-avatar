/**
 * report-endpoint.mjs: the address the visionOS build's Report control posts to, from the REPORT_ENDPOINT build key.
 *
 * apps/vision-pro/vite.config.ts reads the key and compiles it into the bundle. The release commands, build:avp and
 * build:avp:store, run this file first. A visionOS release build without a usable address does not build, so a store
 * build cannot ship with a Report control that sends nowhere. A development build may leave the key empty; the Report
 * sheet then says that nothing is sent.
 *
 * Plain JavaScript, like vite-vad-assets.mjs, so that vite.config.ts and `node` can both run it. The messages never
 * repeat the value, which may carry a credential in its query.
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * The REPORT_ENDPOINT value, trimmed. Empty is allowed unless `release` is set. Throws on a value that is not a web
 * address, and, in a release build, on one that is not https.
 */
export function checkReportEndpoint(value, { release = false } = {}) {
  const endpoint = String(value ?? '').trim()
  if (!endpoint) {
    if (release) {
      throw new Error(
        'REPORT_ENDPOINT is empty. A visionOS release build needs the address its Report control posts to: set it in apps/vision-pro/.env.local.'
      )
    }
    return ''
  }
  let url
  try {
    url = new URL(endpoint)
  } catch {
    throw new Error('REPORT_ENDPOINT is not a web address. Give the full address of the report route, with its scheme.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('REPORT_ENDPOINT must start with https:// (or http:// in a development build).')
  }
  if (release && url.protocol !== 'https:') {
    throw new Error(
      'REPORT_ENDPOINT must start with https:// in a release build: the app loads over https, and browsers block its requests to http.'
    )
  }
  return endpoint
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    checkReportEndpoint(process.env.REPORT_ENDPOINT, { release: true })
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exit(1)
  }
}
