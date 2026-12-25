import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkRelease, nativeFiles } from '../scripts/check-release.mjs'
import { plan, verifyIdentity } from '../../vision-pro/scripts/store-build.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const read = file => readFileSync(join(root, file), 'utf8')
const candidate = JSON.parse(read('release/candidate.json'))

test('all native projects and the Snap recipe match the release candidate', () => {
  assert.deepEqual(checkRelease(), candidate)
  assert.throws(() => checkRelease(root, { build: '501008' }), /build differs/)
  assert.throws(() => checkRelease(root, { appleVersion: '1.1' }), /appleVersion differs/)
  assert.throws(() => checkRelease(root, { version: '1.1.0' }), /version differs/)
  const project = read('apps/mobile/ios/App/App.xcodeproj/project.pbxproj')
  for (const setting of ['TARGETED_DEVICE_FAMILY = "1,2";', 'PRODUCT_BUNDLE_IDENTIFIER = com.companionintelligence.avatar;']) {
    assert.equal(project.split(setting).length, 3)
  }
  for (const name of ['mobile-release', 'native-release', 'native-build', 'snap-build', 'windows-store']) {
    assert.match(read('.github/workflows/' + name + '.yml'), /node apps\/mobile\/scripts\/check-release\.mjs/)
  }
})

test('a single stale version in any platform fails before signing', t => {
  const dir = mkdtempSync(join(tmpdir(), 'candidate-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const copy = file => {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    copyFileSync(join(root, file), join(dir, file))
  }
  copy('release/candidate.json')
  for (const [file] of nativeFiles) copy(file)
  for (const [file, pattern] of nativeFiles) {
    const stale = read(file).replace(pattern, (line, version) => line.replace(version, '999'))
    writeFileSync(join(dir, file), stale)
    assert.throws(() => checkRelease(dir), /matching/, file)
    copy(file)
  }
})

const env = { XR_TEAM_ID: 'ABCDE12345', XR_BUNDLE_ID: 'com.example.vision',
  REPORT_ENDPOINT: 'https://reports.example.org/post', XR_PROD_SERVER: 'https://spatial.example.org/' }

test('visionOS uses the Apple marketing version and a separate build number', () => {
  const target = plan(env, true)
  assert.match(target.settings, /MARKETING_VERSION = 1\.3\nCURRENT_PROJECT_VERSION = 504006\n/)
  assert.equal(target.args[0], 'build')
  assert.equal(target.args[target.args.indexOf('--version') + 1], String(candidate.build))
  const info = { CFBundleIdentifier: env.XR_BUNDLE_ID, CFBundleVersion: String(candidate.build),
    CFBundleShortVersionString: candidate.appleVersion, CFBundleSupportedPlatforms: ['XROS'] }
  verifyIdentity(info, target)
  for (const key of Object.keys(info)) assert.throws(() => verifyIdentity({ ...info, [key]: 'wrong' }, target))
})

test('visionOS rejects missing reporting, stale identity, unsafe URLs and credentials without logging their values', () => {
  for (const bad of [{ REPORT_ENDPOINT: '' }, { XR_TEAM_ID: '' }, { XR_VERSION: '1.1' },
    { XR_BUNDLE_ID: 'com.webspatial.test' }, { XR_PROD_SERVER: 'https://example.org/?key=fixture' },
    { XR_DEV_PASSWORD: 'fixture' }, { VITE_PROVIDER_API_KEY: 'fixture' }]) {
    assert.throws(() => plan({ ...env, ...bad }, true), err => !String(err).includes('fixture'))
  }
  assert.doesNotMatch(read('apps/vision-pro/package.json'), /--p=|XR_DEV_PASSWORD|webspatial-builder publish/)
})

test('the direct APK consumes a separate mobile build and verifies its packaged bytes', () => {
  const workflow = read('.github/workflows/native-release.yml')
  const [prepare, jobs] = workflow.split('\n  desktop:\n')
  const [desktop, remainder] = jobs.split('\n  android:\n')
  const android = remainder.split(/\n  [a-z-]+:\n/)[0]
  assert.match(prepare, /VITE_XR_PACKAGE: desktop[\s\S]+name: web-dist[\s\S]+VITE_XR_PACKAGE: mobile[\s\S]+build:web:store[\s\S]+name: android-web-dist/)
  assert.match(desktop, /name: web-dist\s+path: apps\/web\/dist/)
  assert.match(android, /name: android-web-dist\s+path: apps\/web\/dist/)
  assert.doesNotMatch(android, /name: web-dist\s/)
  assert.ok(android.includes('check_payload.py apps/web/dist "$apk"'))
})

test('store uploads verify the selected mobile payload after packaging', () => {
  const ios = read('apps/mobile/scripts/ios-store-build.sh')
  const guard = ios.indexOf('scripts/check_payload.py')
  assert.ok(guard > ios.indexOf('export_archive export') && guard < ios.indexOf('export_archive upload'))
  assert.ok(read('.github/workflows/mobile-release.yml').includes('check_payload.py ../../web/dist "$apk" "$aab"'))
})
