// Verify the committed native candidates before any signing step. No dependency install, writes or credentials.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { files as desktopFiles } from '../../desktop/scripts/store-version.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
export const nativeFiles = [
  ...desktopFiles,
  ['apps/mobile/package.json', /^  "version": "([^"]+)"/m],
  ['apps/vision-pro/package.json', /^  "version": "([^"]+)"/m],
  ['apps/vision-pro/public/manifest.json', /^  "version": "([^"]+)"/m],
  ['apps/mobile/android/app/build.gradle', /^\s*versionName "([^"]+)"/m],
  ['apps/mobile/android/app/build.gradle', /^\s*versionCode (\d+)\s*$/m, 'build'],
  ['apps/mobile/ios/App/App.xcodeproj/project.pbxproj', /MARKETING_VERSION = ([^;]+);/, 'appleVersion', 2],
  ['apps/mobile/ios/App/App.xcodeproj/project.pbxproj', /CURRENT_PROJECT_VERSION = ([^;]+);/, 'build', 2],
]

export function checkRelease(dir = root, overrides = {}) {
  const read = file => readFileSync(resolve(dir, file), 'utf8')
  const candidate = JSON.parse(read('release/candidate.json'))
  const { version, appleVersion, build } = candidate
  if (typeof version !== 'string' || !/^[1-9]\d*\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ||
    version.split('.').some(part => Number(part) > 65535)) throw new Error('Invalid three-part store version')
  if (appleVersion !== version.replace(/\.0$/, '')) throw new Error('Apple marketing version disagrees with the release')
  if (!Number.isSafeInteger(build) || build < 1 || build > 999999999) throw new Error('Invalid native build number')
  for (const [file, pattern, key = 'version', count = 1] of nativeFiles) {
    const matches = [...read(file).matchAll(new RegExp(pattern.source, pattern.flags + 'g'))]
    if (matches.length !== count || matches.some(m => m[1] !== String(candidate[key]))) {
      throw new Error(file + ' must have ' + count + ' matching ' + key + ' value(s) for this candidate')
    }
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value && String(candidate[key]) !== value) throw new Error('Requested ' + key + ' differs from release/candidate.json')
  }
  return candidate
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = process.argv[2]
  const candidate = checkRelease(root, flag === '--workflow' ? {
    version: process.env.STORE_VERSION,
    appleVersion: process.env.IOS_VERSION,
    build: process.env.BUILD_NUMBER,
  } : {})
  if (flag === '--build') console.log(candidate.build)
  else if (flag === '--apple') console.log(candidate.appleVersion)
  else if (!flag || flag === '--workflow') {
    console.log('Native versions agree', candidate.version, 'Apple', candidate.appleVersion, 'build', candidate.build)
  } else throw new Error('Expected --workflow, --build or --apple')
}
