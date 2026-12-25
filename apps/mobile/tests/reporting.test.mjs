import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { verifyReports } from '../../../scripts/check-xr-reports.mjs'
import { plan } from '../../vision-pro/scripts/store-build.mjs'

const dsn = 'https://0123456789abcdef0123456789abcdef@o1.ingest.us.sentry.io/42'
const payload = '"avatar.xr.errors."; "unhandled_rejection"; ' + JSON.stringify(dsn)
test('the selected public destination is the only permitted one', t => {
  const dir = mkdtempSync(join(tmpdir(), 'june-privacy-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = code => writeFileSync(join(dir, 'app.js'), code)
  put('app()')
  assert.equal(verifyReports(dir).reporting, 'unconfigured')
  assert.throws(() => verifyReports(dir, dsn))
  put(payload)
  assert.equal(verifyReports(dir, dsn).reporting, 'opt-in')
  assert.throws(() => verifyReports(dir))
  for (const source of [JSON.stringify(dsn), payload + 'captureException', payload + ' sntrys_',
    payload + JSON.stringify(dsn + '7'), payload.replace('/42','/426'), payload + ' https://o1.ingest.de.sentry.io/123']) {
    put(source)
    assert.throws(() => verifyReports(dir, dsn), err => !String(err).includes('0123456789'))
  }
})
test('Vision Pro packaging distinguishes public project addresses from API credentials', () => {
  const env = { XR_TEAM_ID: 'ABCDE12345', XR_BUNDLE_ID: 'com.example.vision',
    REPORT_ENDPOINT: 'https://reports.example.org/post', XR_PROD_SERVER: 'https://spatial.example.org/' }
  assert.ok(plan({ ...env, XR_SENTRY_DSN: dsn }, true))
  for (const value of ['bad', dsn.replace('@', ':private@'), dsn.replace('.io/', '.io.other/'), dsn + '?q=1']) {
    assert.throws(() => plan({ ...env, XR_SENTRY_DSN: value }, true), /Invalid public XR/)
  }
})
test('iOS declares optional diagnostic data for app functionality only', () => {
  const file = new URL('../ios/App/App/PrivacyInfo.xcprivacy', import.meta.url)
  const entries = readFileSync(file, 'utf8').split('</dict>').filter(section => section.includes('TypeOtherDiagnosticData'))
  assert.equal(entries.length, 1)
  for (const key of ['Linked','Tracking']) assert.match(entries[0], new RegExp('Type'+key+'</key>\\s*<false/>'))
  assert.deepEqual(entries[0].match(/TypePurpose\w+/g), ['TypePurposes', 'TypePurposeAppFunctionality'])
})
