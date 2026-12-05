import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { exportOptions, manualSigning } from './xcode-manual-signing.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const project = readFileSync(path.join(root, 'apps/mobile/ios/App/App.xcodeproj/project.pbxproj'), 'utf8')
const settings = (text, id) => new RegExp(`\\n\\t\\t${id} /\\* \\w+ \\*/ = \\{[\\s\\S]*?\\n\\t\\t\\t\\};`).exec(text)[0]
const configurationIds = (text) =>
  /Build configuration list for PBXNativeTarget "App" \*\/ = \{[\s\S]*?buildConfigurations = \(([\s\S]*?)\);/
    .exec(text)[1]
    .match(/[0-9A-F]{24}/g)

describe('manual signing for CI', () => {
  const signed = manualSigning(project, { target: 'App', team: 'ABCDE12345', profile: 'Avatar "store" profile' })
  const [debug, release] = configurationIds(project)

  it('signs the app target\'s Release configuration with the named profile', () => {
    const block = settings(signed, release)
    expect(block).toContain('CODE_SIGN_STYLE = Manual;')
    expect(block).toContain('CODE_SIGN_IDENTITY = "Apple Distribution";')
    expect(block).toContain('DEVELOPMENT_TEAM = ABCDE12345;')
    expect(block).toContain('PROVISIONING_PROFILE_SPECIFIER = "Avatar \\"store\\" profile";')
    expect(block).not.toContain('CODE_SIGN_STYLE = Automatic;')
    expect(block).toContain('PRODUCT_BUNDLE_IDENTIFIER = com.companionintelligence.avatar;')
    expect(block).toContain('"@executable_path/Frameworks",')
  })

  it('leaves every other configuration as it was', () => {
    expect(settings(signed, debug)).toBe(settings(project, debug))
    expect(signed.replace(settings(signed, release), '')).toBe(project.replace(settings(project, release), ''))
  })

  it('is the same when run twice', () => {
    expect(manualSigning(signed, { target: 'App', team: 'ABCDE12345', profile: 'Avatar "store" profile' })).toBe(signed)
  })

  it('refuses a bad team, a missing profile and an unknown target', () => {
    expect(() => manualSigning(project, { target: 'App', team: 'abc', profile: 'p' })).toThrow(/team ID/)
    expect(() => manualSigning(project, { target: 'App', team: 'ABCDE12345', profile: '' })).toThrow(/profile/)
    expect(() => manualSigning(project, { target: 'Nope', team: 'ABCDE12345', profile: 'p' })).toThrow(/no target/)
  })
})

describe('App Store Connect export options', () => {
  const options = exportOptions({ team: 'ABCDE12345', profile: "Owner's <store> & profile", bundleId: 'com.companionintelligence.avatar' })

  it('exports for App Store Connect with the named profile and keeps our version numbers', () => {
    expect(options).toContain('<key>method</key>\n\t<string>app-store-connect</string>')
    expect(options).toContain('<key>destination</key>\n\t<string>export</string>')
    expect(options).toContain('<key>com.companionintelligence.avatar</key>\n\t\t<string>Owner\'s &lt;store&gt; &amp; profile</string>')
    expect(options).toContain('<key>manageAppVersionAndBuildNumber</key>\n\t<false/>')
  })

  it('uploads only when asked', () => {
    const upload = exportOptions({ team: 'ABCDE12345', profile: 'p', bundleId: 'com.example.app', destination: 'upload' })
    expect(upload).toContain('<string>upload</string>')
    expect(() => exportOptions({ team: 'ABCDE12345', profile: 'p', bundleId: 'com.example.app', destination: 'submit' })).toThrow(/destination/)
  })
})
