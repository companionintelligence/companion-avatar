import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkMSIX, steamPreview } from '../scripts/check-desktop-package.mjs'
import { configureSnap } from '../scripts/snap-inputs.mjs'

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'store-check-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('MSIX payload requires x64, correctly sized logos and licenses', t => {
  const dir = scratch(t)
  mkdirSync(join(dir, 'Assets'))
  const exe = join(dir, 'avatar-companion-desktop.exe')
  const data = Buffer.alloc(90)
  data.write('MZ')
  data.writeUInt32LE(64, 60)
  data.write('PE', 64)
  data.writeUInt16LE(0x20b, 88)
  function machine(code) {
    data.writeUInt16LE(code, 68)
    writeFileSync(exe, data)
  }
  function logo(name, size) {
    const png = Buffer.alloc(24)
    png.write('89504e470d0a1a0a0000000d49484452', 'hex')
    png.writeUInt32BE(size, 16)
    png.writeUInt32BE(size, 20)
    writeFileSync(join(dir, 'Assets', name + '.png'), png)
  }
  machine(0xaa64)
  assert.throws(() => checkMSIX(dir), /x64/)
  machine(0x8664)
  logo('Square44x44Logo', 44)
  logo('Square150x150Logo', 150)
  logo('StoreLogo', 100)
  assert.throws(() => checkMSIX(dir), /StoreLogo/)
  logo('StoreLogo', 50)
  writeFileSync(join(dir, 'LICENSE.txt'), 'PolyForm')
  const notices = join(dir, 'THIRD-PARTY-NOTICES.txt')
  writeFileSync(notices, 'Kokoro-82M react-ai-voice-avatar')
  assert.throws(() => checkMSIX(dir), /Rocketbox/)
  writeFileSync(notices, 'Kokoro-82M react-ai-voice-avatar Rocketbox')
  checkMSIX(dir)
})

test('Snap accepts only development channels and validated public project addresses', () => {
  const recipe = readFileSync(new URL('../../../snap/snapcraft.yaml', import.meta.url), 'utf8')
  const dsn = 'https://' + 'a'.repeat(32) + '@o1.ingest.us.sentry.io/1'
  assert.equal(configureSnap(recipe, 'none'), recipe)
  assert.match(configureSnap(recipe, 'edge', dsn), /VITE_XR_SENTRY_DSN:/)
  assert.throws(() => configureSnap(recipe, 'beta', dsn + '\nother: value'), /Invalid/)
  assert.throws(() => configureSnap(recipe, 'beta', 'https://example.invalid'), /Invalid/)
  for (const channel of ['stable', 'candidate', 'bogus']) assert.throws(() => configureSnap(recipe, channel), /grade/)
})

test('Steam planning requires two distinct depots and cannot publish or overwrite', t => {
  const dir = join(scratch(t), 'preview')
  const ids = { STEAM_APP_ID: '900001', STEAM_WINDOWS_DEPOT: '900002', STEAM_LINUX_DEPOT: '900003' }
  assert.throws(() => steamPreview(dir, { ...ids, STEAM_APP_ID: '01"\n' }), /ID/)
  assert.throws(() => steamPreview(dir, { ...ids, STEAM_WINDOWS_DEPOT: '900003' }), /distinct/)
  steamPreview(dir, ids)
  const plan = readFileSync(join(dir, 'preview.vdf'), 'utf8')
  assert.match(plan, /"Preview" "1"/)
  assert.doesNotMatch(plan, /SetLive/i)
  assert.match(plan, /"900002"[^}]*windows\/\*/)
  assert.match(plan, /"900003"[^}]*linux\/\*/)
  assert.throws(() => steamPreview(dir, ids), /EEXIST/)
})
