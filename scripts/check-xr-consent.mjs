// Exercise compiled code with an isolated browser and intercepted requests.
// This never forwards a report to Sentry or reads the user's profile.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { verifyReports } from './check-xr-reports.mjs'
import { readFileSync } from 'node:fs'

const [dir = 'apps/web/dist', channel = 'web'] = process.argv.slice(2)
const candidate = JSON.parse(readFileSync('release/candidate.json'))
const address = process.env.VITE_XR_SENTRY_DSN
assert.ok(address, 'Provide the public ingest address used by the fixture build')
verifyReports(dir, address)
const expected = new URL(address)
const root = resolve('apps/web')
const { preview } = await import(pathToFileURL(createRequire(resolve(root, 'package.json')).resolve('vite')))
const server = await preview({ root, configFile: false, build: { outDir: resolve(dir) },
  preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
let browser
try {
  browser = await chromium.launch({ channel: process.env.JUNE_CHROME === '1' ? 'chrome' : undefined,
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1180, height: 820 } })
  page.setDefaultTimeout(45000)
  const reports = []
  let checks = 0
  let allow = false
  await page.route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === origin && url.pathname === '/api/config/telemetry') {
      checks++
      return route.fulfill({ json: { enabled: allow } })
    }
    if (url.hostname === expected.hostname) {
      reports.push(req)
      return route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } })
    }
    if (url.origin !== origin || !['GET', 'HEAD'].includes(req.method())) return route.abort()
    return route.continue()
  })
  const click = name => page.getByRole('button', { name, exact: true }).first().click()
  const checkbox = page.getByRole('checkbox', { name: 'Share error codes' })
  const fire = kind => page.evaluate(k => {
    window.dispatchEvent(new ErrorEvent(k, { message: 'private phrase', filename: 'private-url' }))
  }, kind)
  await page.goto(origin + '/?env=retrofutura', { waitUntil: 'domcontentloaded' })
  await click('Continue')
  await page.getByText('June · Scripted tour').waitFor()
  await click('Show Controls')
  await click('Settings')
  assert.equal(await checkbox.isChecked(), false)
  await fire('error')
  await page.waitForTimeout(200)
  assert.equal(checks + reports.length, 0)
  await checkbox.check()
  await fire('error')
  if (channel === 'web') {
    await page.waitForTimeout(350)
    assert.equal(checks, 1)
    assert.equal(reports.length, 0)
    allow = true
    await fire('unhandledrejection')
  }
  for (let n = 0; n < 50 && reports.length === 0; n++) await page.waitForTimeout(100)
  assert.equal(reports.length, 1)
  const request = reports[0]
  const url = new URL(request.url())
  assert.ok(url.protocol === 'https:' && url.pathname === '/api' + expected.pathname + '/envelope/' &&
    url.searchParams.get('sentry_key') === expected.username, 'Project mismatch')
  assert.ok(!request.headers().cookie && !request.headers().referer && !request.headers().authorization)
  const parts = request.postData().trim().split('\n').map(line => JSON.parse(line))
  const event = parts[2]
  assert.match(event.event_id, /^[a-f0-9]{32}$/)
  assert.ok(Number.isInteger(event.timestamp))
  assert.deepEqual(parts, [{ event_id: event.event_id }, { type: 'event' }, {
    event_id: event.event_id, platform: 'javascript', timestamp: event.timestamp, level: 'error',
    release: 'companion-avatar@' + candidate.version + '+' + candidate.build, tags: { channel },
    message: 'avatar.xr.' + (channel === 'web' ? 'unhandled_rejection' : 'runtime_error')
  }])
  await fire(channel === 'web' ? 'unhandledrejection' : 'error')
  await checkbox.uncheck()
  await fire('unhandledrejection')
  await page.waitForTimeout(350)
  assert.equal(reports.length, 1)
  assert.equal(checks, channel === 'web' ? 2 : 0)
  assert.equal(await checkbox.isChecked(), false)
  console.log('PASS', channel, 'consent, destination, payload allowlist, suppression, switch off;', checks, 'operator checks; zero live sends')
} finally {
  await browser?.close()
  await server.close()
}
