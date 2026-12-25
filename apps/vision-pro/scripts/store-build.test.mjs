import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { plan, verifyHost, verifyPrivacy, writeVisionConfig } from './store-build.mjs'

test('the app target receives its own plist and retains the candidate versions', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vision-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const settings = 'MARKETING_VERSION = 1.2\nCURRENT_PROJECT_VERSION = 504004\n'
  const config = readFileSync(writeVisionConfig(dir, { settings }), 'utf8')
  assert.ok(config.startsWith(settings))
  assert.ok(config.includes('JUNE_INFO_web_spatial = ' + join(dir, 'Avatar.plist')))
  assert.ok(config.includes('INFOPLIST_FILE = $(JUNE_INFO_$(TARGET_NAME:identifier))'))
  const plist = readFileSync(join(dir, 'Avatar.plist'), 'utf8')
  assert.match(plist, /NSMicrophoneUsageDescription/)
  assert.match(plist, /UIApplicationSceneManifest/)
  assert.doesNotMatch(plist, /NSAppTransportSecurity|NSAllowsArbitraryLoads/)
})

test('an exported application must disclose microphone use and keep transport defaults', () => {
  const valid = { NSMicrophoneUsageDescription: 'Ask a question by voice' }
  verifyPrivacy(valid)
  for (const bad of [{}, { NSMicrophoneUsageDescription: ' ' },
    { ...valid, NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } },
    { ...valid, NSAppTransportSecurity: { NSExceptionDomains: {} } }]) {
    assert.throws(() => verifyPrivacy(bad), /microphone/)
  }
})

test('the hosted origin must serve this spatial build before signing', async () => {
  const base = 'https://spatial.example/'
  const html = '<!doctype html><html lang="en" class="is-spatial dark">'
  const manifest = readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8')
  const site = (page, data) => async (url, options) => {
    assert.equal(options.redirect, 'error')
    assert.equal(url.origin + '/', base)
    assert.ok(['/', '/manifest.json'].includes(url.pathname))
    return new Response(url.pathname === '/' ? page : data)
  }
  await verifyHost(base, site(html, manifest))
  await assert.rejects(verifyHost(base, site('<html class="dark">', manifest)), /entry point/)
  await assert.rejects(verifyHost(base, site(html, html)), /manifest/)
  await assert.rejects(verifyHost(base, site(html, '{}')), /manifest/)
  await assert.rejects(verifyHost(base, async () => new Response('', { status: 403 })), /403/)
})

test('Deno and pnpm package locally through the same validated WebSpatial tasks', () => {
  const read = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'))
  const { tasks } = read('deno.json')
  const { scripts } = read('package.json')
  for (const commands of [tasks, scripts]) {
    assert.doesNotMatch(JSON.stringify(commands), /publish:avp|webspatial-builder publish|XR_DEV_PASSWORD|--p=/)
  }
  for (const [task, mode] of [['check:avp', 'check'], ['build:avp', 'preview'], ['build:avp:store', 'store']]) {
    assert.equal(tasks[task], 'pnpm run ' + task)
    assert.equal(scripts[task], 'dotenv -e .env.local -- node scripts/store-build.mjs ' + mode)
  }
})

test('a visionOS update can advance independently of the mobile version', () => {
  const env = { XR_TEAM_ID: 'ABCDE12345', XR_BUNDLE_ID: 'com.example.vision',
    XR_PROD_SERVER: 'https://spatial.example.com', REPORT_ENDPOINT: 'https://spatial.example.com/report' }
  const candidate = { appleVersion: '1.2', build: 504004 }
  const result = plan({ ...env, XR_BUILD_NUMBER: '504005' }, true, candidate)
  assert.equal(result.appleVersion, '1.2')
  assert.equal(result.build, 504005)
  assert.equal(result.args[result.args.indexOf('--version') + 1], '504005')
  assert.match(result.settings, /CURRENT_PROJECT_VERSION = 504005/)
  assert.equal(plan(env, true, candidate).build, candidate.build)
  for (const supplied of ['0','0504005','-1','500004','1.2','1e9','504005\nA=1','1000000000'])
    assert.throws(() => plan({ ...env, XR_BUILD_NUMBER: supplied }, true, candidate), /XR_BUILD_NUMBER/)
})

test('restores stale visionOS scene IDs and retains panel geometry', async () => {
  const { restoreWindow } = await import('./vision-builder.mjs')
  const sdk = '            let spatialScene = SpatialApp.Instance.getScene(windowData)\n' +
    '            SpatialSceneView(spatialScene: spatialScene!)'
  const window = sdk + '\n        }\n        .windowStyle(.plain)\n'
  const volume = sdk + '\n            .frame(minWidth: 5)\n        }\n        .windowStyle(.volumetric)'
  const result = restoreWindow(window + volume)
  assert.doesNotMatch(result, /spatialScene!/)
  assert.match(result, /if let scene = app.getScene\(windowData\)/)
  assert.match(result, /windowData = app.createScene\(startURL, .window,/)
  assert.match(result, /windowData = app.createScene\(startURL, .volume,/)
  assert.match(result, /\.frame\(minWidth: 5\)/)
  for (const invalid of [result, window, volume + window, '']) {
    assert.throws(() => restoreWindow(invalid), /scene template/)
  }
})
