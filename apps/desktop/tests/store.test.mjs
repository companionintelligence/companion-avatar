import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { hostLines, verify } from '../scripts/store-payload.mjs'
import { files, prepare } from '../scripts/store-version.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'avatar-store-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  return dir
}
function staged(t) {
  const dir = temp(t)
  for (const file of [...files.map(([f]) => f), 'apps/desktop/scripts/windows-store.ps1']) {
    mkdirSync(dirname(join(dir, file)), {recursive: true})
    copyFileSync(join(root, file), join(dir, file))
  }
  return dir
}

test('desktop release version stages all native and Snap metadata together', t => {
  const dir = staged(t)
  prepare(dir, '1.2.0')
  for (const [file, pattern] of files) {
    assert.equal(pattern.exec(readFileSync(join(dir, file), 'utf8'))[1], '1.2.0')
  }
  for (const version of ['1.2', '0.2.1', '1.2.3.4', '1.02.3', '1.65536.0', '1.2.0-rc1']) {
    assert.throws(() => prepare(dir, version), /numeric/)
  }
  writeFileSync(join(dir, 'snap/snapcraft.yaml'), "version: '1.1.0'\n")
  assert.throws(() => prepare(dir, '1.3.0'), /inconsistent/)
  assert.equal(JSON.parse(readFileSync(join(dir, 'apps/desktop/package.json'), 'utf8')).version, '1.2.0')
})

test('desktop assets include every June clip, every recorded line, legal files and no private QA bridge', t => {
  const dir = temp(t)
  const write = (file, data = 'test') => {
    mkdirSync(dirname(join(dir, file)), {recursive:true})
    writeFileSync(join(dir, file), data)
  }
  write('index.html')
  write('assets/environments/bay07-02.glb')
  write('assets/environments/bay07.wav')
  write('credits/react-ai-voice-avatar.txt')
  write('assets/avatars/rocketbox/Female_Adult_07.mid.glb')
  write('assets/animations/rocketbox/rocketbox-anims-female.glb')
  for (let i = 0; i < 11; i++) write('assets/environments/bay07/june-' + String(i).padStart(2,'0') + '.mp3')
  for (const file of hostLines) write(file)
  write('THIRD-PARTY-NOTICES.txt', 'react-ai-voice-avatar Rocketbox Kokoro-82M')
  write('LICENSE.txt', 'PolyForm')
  write('main.js', 'http://localhost:11434')
  assert.equal(verify(dir, dir).tourClips, 11)
  for (const host of ['june', 'maya', 'theo', 'iris', 'felix']) {
    const line = hostLines.find(file => file.startsWith('assets/voices/' + host + '/'))
    rmSync(join(dir, line))
    assert.throws(() => verify(dir, dir), new RegExp('Missing native asset ' + line))
    write(line)
  }
  for (const helper of ['test.js', 'rename.sh']) {
    const path = 'assets/animations/' + helper
    write(path)
    assert.throws(() => verify(dir, dir), /animation helper/)
    rmSync(join(dir, path))
  }
  for (const marker of ['http://127.0.0.1:15430', 'http://localhost:15898', 'x.juneqa', 'https://hub-beta-max-aa.ci0.pw']) {
    write('main.js', marker)
    assert.throws(() => verify(dir, dir), /Private service/)
  }
  write('main.js')
  write('THIRD-PARTY-NOTICES.txt', 'Rocketbox Kokoro-82M')
  assert.throws(() => verify(dir, dir), /react-ai-voice-avatar/)
  write('assets/environments/bay07/june-10.mp3', '')
  assert.throws(() => verify(dir, dir), /june-10/)
})

test('Windows manifest derives identity and numeric version with an escaped display name', t => {
  const dir = staged(t)
  prepare(dir, '1.2.0')
  const make = name => spawnSync('pwsh', ['-NonInteractive','-NoProfile','-File',
    join(dir, 'apps/desktop/scripts/windows-store.ps1'), '-ManifestOnly', '-Name', name,
    '-Publisher', 'CN=Fixture', '-PublisherDisplayName', 'QA & Fixtures'], {encoding:'utf8'})
  const ok = make('Test.Avatar')
  if (ok.error?.code === 'ENOENT' && process.platform !== 'win32') {
    t.skip('Install PowerShell 7 to run the Windows manifest checks')
    return
  }
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, /Name="Test.Avatar".*Publisher="CN=Fixture".*Version="1\.2\.0\.0"/)
  assert.match(ok.stdout, /<PublisherDisplayName>QA &amp; Fixtures<\/PublisherDisplayName>/)
  assert.match(ok.stdout, /Windows.FullTrustApplication/)
  assert.match(ok.stdout, /Name="microphone"/)
  assert.notEqual(make('bad/name').status, 0)
})

test('Flatpak uses the desktop executable and avoids blanket device and home grants', () => {
  const f = JSON.parse(readFileSync(join(root, 'apps/desktop/flatpak/computer.ci.avatar.json')))
  assert.equal(f.id, 'computer.ci.avatar')
  assert.equal(f.command, 'avatar-companion-desktop')
  assert.ok(f['finish-args'].includes('--socket=pulseaudio'))
  assert.ok(f['finish-args'].includes('--device=dri'))
  assert.ok(!f['finish-args'].some(a => a.includes('--filesystem=') || a === '--device=all'))
  for (const file of ['LICENSE.txt','THIRD-PARTY-NOTICES.txt']) {
    assert.ok(f.modules[0]['build-commands'].some(command => command.endsWith('/' + file)))
  }
})

test('renewed Developer ID certificates require exact disambiguation and exclude other identity classes', async () => {
  const { identity } = await import('../scripts/developer-identity.mjs')
  const name = 'Developer ID Application: Example (ABCD123456)'
  const old = 'A'.repeat(40)
  const current = 'B'.repeat(40)
  const other = 'C'.repeat(40)
  const list = '  1) ' + old + ' "' + name + '"\n  2) ' + current + ' "' + name + '"\n  3) ' + other + ' "Apple Distribution: Example"'
  assert.throws(() => identity(list), /Multiple/)
  assert.throws(() => identity(list, name), /Multiple/)
  assert.throws(() => identity(list, other), /No matching/)
  assert.throws(() => identity(list, 'Developer ID Application: Ex'), /No matching/)
  assert.equal(identity(list, current.toLowerCase()), current)
  assert.equal(identity(list.split('\n')[0], name), old)
})

test('both Mac store architectures embed the same verified desktop snapshot', () => {
  const script = readFileSync(join(root, 'apps/desktop/scripts/macos-appstore.sh'), 'utf8')
  assert.ok(script.includes('frontendDist: resolve(configPath, "../payload")'))
  const build = script.indexOf('VITE_XR_PACKAGE=desktop pnpm --filter @ci-avatar/web build')
  const copy = script.indexOf('cp -R "$DESKTOP_DIR/../web/dist" "$WORK_DIR/payload"')
  const check = script.indexOf('verify(process.argv[2]')
  assert.ok(build > 0 && build < copy && copy < check && check < script.indexOf('pnpm exec tauri build'))
})

test('Mac App Store builds share the iOS listing without changing direct installs', () => {
  const script = readFileSync(join(root, 'apps/desktop/scripts/macos-appstore.sh'), 'utf8')
  const direct = JSON.parse(readFileSync(join(root, 'apps/desktop/src-tauri/tauri.conf.json'), 'utf8'))
  const ios = readFileSync(join(root, 'apps/mobile/ios/App/App.xcodeproj/project.pbxproj'), 'utf8')
  const id = script.match(/^BUNDLE_ID="([^"]+)"$/m)[1]
  assert.equal(id, 'com.companionintelligence.avatar')
  assert.ok(ios.includes('PRODUCT_BUNDLE_IDENTIFIER = ' + id + ';'))
  assert.ok(script.includes('identifier: bundleId,'))
  assert.equal(direct.identifier, 'computer.ci.avatar')
})
