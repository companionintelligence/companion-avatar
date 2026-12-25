#!/usr/bin/env node
/**
 * xcode-manual-signing.mjs: makes one target's Release configuration sign with a named distribution
 * profile, for CI. Signing settings given to xcodebuild on the command line apply to every target,
 * and Swift package targets refuse a provisioning profile, so the app target is changed instead.
 *
 *   SIGNING_TEAM=ABCDE12345 SIGNING_PROFILE="profile name" \
 *     node scripts/xcode-manual-signing.mjs <project.pbxproj> <target>
 *
 *   SIGNING_TEAM=... SIGNING_PROFILE=... \
 *     node scripts/xcode-manual-signing.mjs --export-options <out.plist> <bundle id> <export|upload>
 *
 * The second form writes App Store Connect export options for the same manual signing, with
 * Xcode's own version numbering turned off; `upload` sends the build to App Store Connect.
 * SIGNING_IDENTITY defaults to "Apple Distribution". The project file is rewritten in place:
 * callers that keep the checkout restore it. Used by apps/mobile/scripts/ios-store-build.sh.
 */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const MANAGED = /^\t\t\t\t"?(?:CODE_SIGN_IDENTITY|CODE_SIGN_STYLE|DEVELOPMENT_TEAM|PROVISIONING_PROFILE|PROVISIONING_PROFILE_SPECIFIER)(?:\[[^\]]*\])?"? = .*;$/

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const quoted = (value) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

function checkSigning(team, profile) {
  if (!/^[A-Z0-9]{10}$/.test(team ?? '')) throw new Error('the team ID must be 10 characters, A-Z and 0-9')
  if (!profile || /[\r\n]/.test(profile)) throw new Error('a provisioning profile name is needed')
}

const xml = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function exportOptions({ team, profile, bundleId, destination = 'export', identity = 'Apple Distribution' }) {
  checkSigning(team, profile)
  if (!/^[A-Za-z0-9.-]+$/.test(bundleId ?? '')) throw new Error('a bundle id is needed')
  if (!['export', 'upload'].includes(destination)) throw new Error('the destination is export or upload')
  const string = (key, value) => `\t<key>${key}</key>\n\t<string>${xml(value)}</string>`
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    string('method', 'app-store-connect'),
    string('destination', destination),
    string('teamID', team),
    string('signingStyle', 'manual'),
    string('signingCertificate', identity),
    `\t<key>provisioningProfiles</key>\n\t<dict>\n\t\t<key>${xml(bundleId)}</key>\n\t\t<string>${xml(profile)}</string>\n\t</dict>`,
    '\t<key>manageAppVersionAndBuildNumber</key>\n\t<false/>',
    '</dict>',
    '</plist>',
    ''
  ].join('\n')
}

export function manualSigning(pbxproj, { target, team, profile, identity = 'Apple Distribution', configuration = 'Release' }) {
  checkSigning(team, profile)
  const list = new RegExp(
    `/\\* Build configuration list for PBXNativeTarget "?${escapeRegExp(target)}"? \\*/ = \\{[\\s\\S]*?buildConfigurations = \\(([\\s\\S]*?)\\);`
  ).exec(pbxproj)
  if (!list) throw new Error(`no target ${target} in the project`)
  const id = new RegExp(`([0-9A-Za-z]+) /\\* ${escapeRegExp(configuration)} \\*/`).exec(list[1])?.[1]
  if (!id) throw new Error(`target ${target} has no ${configuration} configuration`)
  const block = new RegExp(`(\\n\\t\\t${id} /\\* ${escapeRegExp(configuration)} \\*/ = \\{[\\s\\S]*?buildSettings = \\{\\n)([\\s\\S]*?)(\\n\\t\\t\\t\\};)`)
  if (!block.test(pbxproj)) throw new Error(`no build settings for ${target} ${configuration}`)
  return pbxproj.replace(block, (_, head, settings, tail) => {
    const kept = settings.split('\n').filter((line) => !MANAGED.test(line))
    const added = [
      `CODE_SIGN_IDENTITY = ${quoted(identity)};`,
      'CODE_SIGN_STYLE = Manual;',
      `DEVELOPMENT_TEAM = ${team};`,
      `PROVISIONING_PROFILE_SPECIFIER = ${quoted(profile)};`
    ].map((line) => `\t\t\t\t${line}`)
    return `${head}${[...kept, ...added].join('\n')}${tail}`
  })
}

// Compared by real path, so a run through a symlinked folder still runs (and still fails).
function runDirectly() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (runDirectly()) {
  const args = process.argv.slice(2)
  const signing = {
    team: process.env.SIGNING_TEAM,
    profile: process.env.SIGNING_PROFILE,
    identity: process.env.SIGNING_IDENTITY || undefined
  }
  try {
    if (args[0] === '--export-options') {
      const [, out, bundleId, destination] = args
      writeFileSync(out, exportOptions({ ...signing, bundleId, destination }))
      console.log(`xcode-manual-signing: wrote App Store Connect export options (${destination}).`)
    } else {
      const [file, target] = args
      writeFileSync(file, manualSigning(readFileSync(file, 'utf8'), { ...signing, target }))
      console.log(`xcode-manual-signing: ${target} Release signs manually with the given profile.`)
    }
  } catch (error) {
    console.error(`xcode-manual-signing: ${error.message}`)
    process.exitCode = 2
  }
}
