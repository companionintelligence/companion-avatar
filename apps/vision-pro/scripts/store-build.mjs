// Prepare a WebSpatial IPA. Uploading is deliberately separate from the build.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkReportEndpoint } from '../../../scripts/report-endpoint.mjs'
import { checkRelease } from '../../mobile/scripts/check-release.mjs'

function publicUrl(value, key) {
  let url
  try { url = new URL(value) } catch { throw new Error(key + ' requires a public HTTPS URL') }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
    /^(?:localhost|127\.|\[::1\])/.test(url.hostname)) {
    throw new Error(key + ' requires a public HTTPS URL without credentials or parameters')
  }
  return url.href
}

export function plan(env, store, candidate = checkRelease()) {
  const { appleVersion, build } = candidate
  const { XR_TEAM_ID: team, XR_BUNDLE_ID: id } = env
  if (!/^[A-Z0-9]{10}$/.test(team ?? '')) throw new Error('Set XR_TEAM_ID to the registered team')
  if (!/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+){2,}$/.test(id ?? '') || id === 'com.webspatial.test') {
    throw new Error('Set XR_BUNDLE_ID to the existing visionOS app identifier')
  }
  if (env.XR_VERSION && env.XR_VERSION !== appleVersion) throw new Error('XR_VERSION differs from candidate')
  if (env.XR_DEV_PASSWORD || Object.entries(env).some(([key, value]) =>
    value && /^VITE_.*(?:TOKEN|PASSWORD|API_KEY|SECRET|DSN)$/i.test(key))) {
    throw new Error('Remove credentials from the WebSpatial build environment')
  }
  if (env.XR_SENTRY_DSN && !/^https:\/\/[a-f0-9]{32}@o\d+\.ingest(?:\.(?:us|de))?\.sentry\.io\/[1-9]\d*$/.test(env.XR_SENTRY_DSN)) {
    throw new Error('Invalid public XR project address')
  }
  const serverKey = store ? 'XR_PROD_SERVER' : 'XR_PRE_SERVER'
  const base = publicUrl(env[serverKey], serverKey)
  publicUrl(checkReportEndpoint(env.REPORT_ENDPOINT, { release: true }), 'REPORT_ENDPOINT')
  // In the pinned builder updateVersion() sets CURRENT_PROJECT_VERSION only.
  const args = ['build', '--platform', 'visionos', '--base', base, '--bundle-id', id, '--teamId', team,
    '--version', String(build)]
  if (store) args.push('--buildType', 'app-store-connect')
  return { id, build, appleVersion, args,
    settings: 'MARKETING_VERSION = ' + appleVersion + '\nCURRENT_PROJECT_VERSION = ' + build + '\n' }
}

export function verifyIdentity(info, expected) {
  if (info.CFBundleIdentifier !== expected.id || info.CFBundleShortVersionString !== expected.appleVersion ||
    info.CFBundleVersion !== String(expected.build) || !info.CFBundleSupportedPlatforms?.includes('XROS')) {
    throw new Error('Unexpected visionOS platform, identity, marketing version or build in exported IPA')
  }
}

function main(mode) {
  if (!['check', 'preview', 'store'].includes(mode)) throw new Error('Choose check, preview or store')
  const expected = plan(process.env, mode !== 'preview')
  if (mode === 'check') return console.log('visionOS candidate inputs OK', expected.appleVersion, expected.build)
  if (process.platform !== 'darwin') throw new Error('Building visionOS requires macOS with Xcode')
  process.chdir(fileURLToPath(new URL('../', import.meta.url)))
  const folder = 'build/' + mode + '-' + expected.build
  if (existsSync(folder)) throw new Error('Use a clean checkout or move the previous output first')
  const temp = mkdtempSync(join(tmpdir(), 'avatar-vision-'))
  try {
    const config = join(temp, 'Version.xcconfig')
    writeFileSync(config, expected.settings, { mode: 0o600 })
    execFileSync('webspatial-builder', [...expected.args, '--export', folder], {
      env: { ...process.env, XR_ENV: 'avp', XCODE_XCCONFIG_FILE: config,
        VITE_XR_SENTRY_DSN: process.env.XR_SENTRY_DSN || '', VITE_XR_PACKAGE: 'vision' }, stdio: 'inherit'
    })
    // This builder can swallow xcodebuild errors. Require one newly exported app.
    const files = readdirSync(folder).filter(file => file.endsWith('.ipa'))
    if (files.length !== 1) throw new Error('Expected one visionOS IPA')
    const ipa = join(folder, files[0])
    const entries = execFileSync('unzip', ['-Z1', ipa], { encoding: 'utf8', maxBuffer: 8 << 20 })
      .split('\n').filter(entry => /^Payload\/[^/]+\.app\/Info\.plist$/.test(entry))
    if (entries.length !== 1) throw new Error('Expected one app bundle')
    const input = execFileSync('unzip', ['-p', ipa, entries[0]])
    verifyIdentity(JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', '-'], { input })), expected)
    console.log('Verified local visionOS IPA', ipa)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2])
