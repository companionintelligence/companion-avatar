import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

// apple-ci-signing.sh with `security` stubbed to hand back a profile's property list, so its checks
// run without a certificate. It reads the list with PlistBuddy, so these run on macOS only.
const script = fileURLToPath(new URL('./apple-ci-signing.sh', import.meta.url))
const made = []
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

const plist = ({ appId = 'ABCDE12345.com.companionintelligence.avatar', devices = false, debuggable = false } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Name</key><string>Avatar App Store</string>
<key>UUID</key><string>01234567-89ab-cdef-0123-456789abcdef</string>
<key>TeamIdentifier</key><array><string>ABCDE12345</string></array>
${devices ? '<key>ProvisionedDevices</key><array><string>device</string></array>' : ''}
<key>Entitlements</key><dict>
<key>application-identifier</key><string>${appId}</string>
<key>get-task-allow</key><${debuggable}/>
</dict></dict></plist>`

function profile(options) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-signing-'))
  made.push(dir)
  for (const sub of ['bin', 'home', 'runner']) mkdirSync(path.join(dir, sub))
  writeFileSync(path.join(dir, 'profile.plist'), plist(options))
  writeFileSync(path.join(dir, 'bin/security'), `#!/bin/bash\n[[ "$1 $2" == "cms -D" ]] && cat "${dir}/profile.plist"\n`)
  chmodSync(path.join(dir, 'bin/security'), 0o755)
  const env = {
    PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}`,
    HOME: path.join(dir, 'home'),
    RUNNER_TEMP: path.join(dir, 'runner'),
    GITHUB_ENV: path.join(dir, 'github-env'),
    APPLE_TEAM_ID: 'ABCDE12345',
    APPLE_PROVISIONING_PROFILE_BASE64: Buffer.from('signed profile').toString('base64')
  }
  const run = (...args) => spawnSync('bash', [script, ...args], { env, encoding: 'utf8' })
  const installed = path.join(dir, 'home/Library/MobileDevice/Provisioning Profiles/01234567-89ab-cdef-0123-456789abcdef.mobileprovision')
  return { run, installed, githubEnv: () => readFileSync(env.GITHUB_ENV, 'utf8') }
}

describe.runIf(process.platform === 'darwin')('the App Store profile of a CI signing run', () => {
  it('installs a matching profile, names it, and removes it again', () => {
    const { run, installed, githubEnv } = profile()
    const result = run('profile', 'com.companionintelligence.avatar')
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('::add-mask::Avatar App Store')
    expect(githubEnv()).toContain('APPLE_PROFILE_NAME=Avatar App Store')
    expect(existsSync(installed)).toBe(true)
    expect(run('cleanup').status).toBe(0)
    expect(existsSync(installed)).toBe(false)
  })

  it.each([
    ['another app', { appId: 'ABCDE12345.com.example.other' }, /not for com\.companionintelligence\.avatar/],
    ['a development device list', { devices: true }, /not an App Store/],
    ['a debuggable build', { debuggable: true }, /not an App Store/]
  ])('refuses a profile for %s', (_, options, message) => {
    const { run, installed } = profile(options)
    const result = run('profile', 'com.companionintelligence.avatar')
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(message)
    expect(existsSync(installed)).toBe(false)
  })
})

describe('apple-ci-signing.sh', () => {
  it.skipIf(process.platform === 'win32')('does nothing outside a CI runner', () => {
    const result = spawnSync('bash', [script, 'keychain'], { env: { PATH: process.env.PATH }, encoding: 'utf8' })
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('RUNNER_TEMP')
  })
})
