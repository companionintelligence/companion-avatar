import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifyHost, verifyPrivacy, writeVisionConfig } from './store-build.mjs'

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
