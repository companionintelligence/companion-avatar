#!/usr/bin/env node
/**
 * xcode-manual-signing.mjs: makes one target's Release configuration sign with a named distribution
 * profile, for CI. Signing settings given to xcodebuild on the command line apply to every target,
 * and Swift package targets refuse a provisioning profile, so the app target is changed instead.
 *
 *   SIGNING_TEAM=ABCDE12345 SIGNING_PROFILE="profile name" \
 *     node scripts/xcode-manual-signing.mjs <project.pbxproj> <target>
 *
 * SIGNING_IDENTITY defaults to "Apple Distribution". The file is rewritten in place: callers that
 * keep the checkout restore it. Used by apps/mobile/scripts/ios-store-build.sh.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const MANAGED = /^\t\t\t\t"?(?:CODE_SIGN_IDENTITY|CODE_SIGN_STYLE|DEVELOPMENT_TEAM|PROVISIONING_PROFILE|PROVISIONING_PROFILE_SPECIFIER)(?:\[[^\]]*\])?"? = .*;$/

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const quoted = (value) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export function manualSigning(pbxproj, { target, team, profile, identity = 'Apple Distribution', configuration = 'Release' }) {
  if (!/^[A-Z0-9]{10}$/.test(team ?? '')) throw new Error('the team ID must be 10 characters, A-Z and 0-9')
  if (!profile || /[\r\n]/.test(profile)) throw new Error('a provisioning profile name is needed')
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

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [file, target] = process.argv.slice(2)
  try {
    const signed = manualSigning(readFileSync(file, 'utf8'), {
      target,
      team: process.env.SIGNING_TEAM,
      profile: process.env.SIGNING_PROFILE,
      identity: process.env.SIGNING_IDENTITY || undefined
    })
    writeFileSync(file, signed)
    console.log(`xcode-manual-signing: ${target} Release signs manually with the given profile.`)
  } catch (error) {
    console.error(`xcode-manual-signing: ${error.message}`)
    process.exitCode = 2
  }
}
