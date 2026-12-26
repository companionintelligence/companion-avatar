import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The rules every build and release workflow keeps: dispatch only, pinned actions, nothing but the
// environment into scripts, a read-only default token, and defaults that sign and publish nothing.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => readFileSync(path.join(root, '.github/workflows', file), 'utf8')

const WORKFLOWS = ['mobile-release.yml', 'native-release.yml', 'native-build.yml', 'snap-build.yml']

/** The text of every `run:` script. */
function runScripts(workflow) {
  const lines = workflow.split('\n')
  const scripts = []
  lines.forEach((line, index) => {
    const match = /^(\s*(?:- )?)run: (.*)$/.exec(line)
    if (!match) return
    if (!/^[|>]/.test(match[2])) return scripts.push(match[2])
    const indent = match[1].length
    const body = []
    for (const next of lines.slice(index + 1)) {
      if (next.trim() && next.search(/\S/) <= indent) break
      body.push(next)
    }
    scripts.push(body.join('\n'))
  })
  return scripts
}

/** The default of a workflow_dispatch input. */
function inputDefault(workflow, name) {
  const block = new RegExp(`^ {6}${name}:\\n((?: {8}.*\\n)+)`, 'm').exec(workflow)?.[1]
  return /^ {8}default: (.*)$/m.exec(block ?? '')?.[1]
}

/** Each job that reads a secret, with the environment it names (null when it names none). */
function secretJobs(workflow) {
  const jobs = workflow.split(/^jobs:\n/m)[1].split(/^(?= {2}[\w-]+:\n)/m)
  return Object.fromEntries(
    jobs
      .filter((job) => /\$\{\{[^}]*\bsecrets\./.test(job))
      .map((job) => [/^ {2}([\w-]+):/.exec(job)[1], /^ {4}environment: (\S+)/m.exec(job)?.[1] ?? null])
  )
}

/** The block of the step with this name. */
function step(workflow, name) {
  const found = workflow.split(/^(?= {6}- )/m).find((block) => block.startsWith(`      - name: ${name}\n`))
  if (!found) throw new Error(`no step named "${name}"`)
  return found
}

/**
 * Runs a step's script with the runner's bash options, in a new folder holding `files`, with only `env`
 * and with `stubs` (bash bodies) as stand-in commands first on PATH. Returns the exit status, the output,
 * what the stand-ins wrote to $LOG and the text of each file named in `keep` (null if there is none).
 */
function runStep(workflow, name, { env = {}, stubs = {}, files = {}, keep = [] } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-step-'))
  try {
    const bin = path.join(dir, 'bin')
    mkdirSync(bin)
    for (const [command, body] of Object.entries(stubs)) {
      writeFileSync(path.join(bin, command), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 })
    }
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.join(dir, path.dirname(file)), { recursive: true })
      writeFileSync(path.join(dir, file), text, { mode: 0o755 })
    }
    const log = path.join(dir, 'log')
    writeFileSync(log, '')
    const [script] = runScripts(step(workflow, name))
    const run = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        HOME: dir,
        LOG: log,
        RUNNER_TEMP: dir,
        GITHUB_OUTPUT: path.join(dir, 'output'),
        GITHUB_STEP_SUMMARY: path.join(dir, 'summary'),
        ...env
      }
    })
    const kept = keep.map((file) => path.join(dir, file)).map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : null))
    return { status: run.status, output: `${run.stdout}${run.stderr}`, log: readFileSync(log, 'utf8'), kept }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// The step scripts are bash.
const noBash = process.platform === 'win32'

describe.each(WORKFLOWS)('.github/workflows/%s', (file) => {
  const workflow = read(file)

  it('starts only when someone dispatches it', () => {
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:/m)
    expect(workflow).not.toMatch(/^ {2}(push|pull_request|pull_request_target|schedule):/m)
  })

  it('pins every action to a commit', () => {
    const uses = [...workflow.matchAll(/^\s+(?:- )?uses: (\S+)/gm)].map((match) => match[1])
    expect(uses.length).toBeGreaterThan(0)
    for (const action of uses) expect(action, action).toMatch(/@[0-9a-f]{40}$/)
  })

  it('gives scripts their values through the environment', () => {
    const scripts = runScripts(workflow)
    expect(scripts.length).toBeGreaterThan(0)
    for (const script of scripts) expect(script).not.toContain('${{')
  })

  it('starts with a read-only token', () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m)
  })
})

describe('by default', () => {
  it.each([
    ['mobile-release.yml', { android_signing: 'throwaway', play_upload: 'none', ios_signing: 'unsigned', testflight_upload: 'false', memory_history: 'false' }],
    ['native-release.yml', { publish: 'false', android_signing: 'throwaway', macos_signing: 'none', windows_signing: 'none' }],
    ['snap-build.yml', { publish: 'none' }]
  ])('%s signs, publishes and uploads nothing', (file, defaults) => {
    const workflow = read(file)
    for (const [name, value] of Object.entries(defaults)) expect(inputDefault(workflow, name), name).toBe(value)
  })
})

describe('jobs that read secrets', () => {
  // Only a job that names an environment can be held for a reviewer (docs/RELEASE-PIPELINES.md).
  it.each([
    ['mobile-release.yml', { android: null, 'play-upload': 'production', ios: null }],
    ['native-release.yml', { android: null, 'sign-macos': 'production', 'sign-windows': 'production' }],
    ['native-build.yml', {}],
    ['snap-build.yml', { publish: 'snap-store' }]
  ])('%s: these jobs, in these environments', (file, expected) => {
    expect(secretJobs(read(file))).toEqual(expected)
  })
})

describe.skipIf(noBash)('mobile-release.yml: the iOS notices', () => {
  const workflow = read('mobile-release.yml')

  it('writes them with the iOS part and the version being built', () => {
    const run = runStep(workflow, 'Third-party notices for the web app, the assets and the iOS app', {
      env: { IOS_VERSION: '1.1' },
      stubs: { node: 'printf "%s " "$@" >> "$LOG"; echo >> "$LOG"' }
    })
    expect(run.status, run.output).toBe(0)
    expect(run.log.trim().split('\n').map((line) => line.trim())).toEqual([
      'scripts/third-party-notices.mjs --parts web --json notices/web.json',
      'scripts/third-party-notices.mjs --parts assets --json notices/assets.json',
      'scripts/third-party-notices.mjs --from notices/web.json --from notices/assets.json --parts ios --app-version 1.1 --out notices/ios'
    ])
  })

  it('puts them in the app, over any that came with the web build', () => {
    const licenses = 'apps/mobile/ios/App/App/public/licenses'
    const run = runStep(workflow, 'Copy the web app and its notices into the iOS project', {
      files: {
        'notices/ios/THIRD-PARTY-NOTICES.txt': 'the iOS app',
        'notices/ios/LICENSE.txt': 'the licence',
        [`${licenses}/THIRD-PARTY-NOTICES.txt`]: 'something older'
      },
      stubs: { pnpm: ':' },
      keep: [`${licenses}/THIRD-PARTY-NOTICES.txt`, `${licenses}/LICENSE.txt`]
    })
    expect(run.status, run.output).toBe(0)
    expect(run.kept).toEqual(['the iOS app', 'the licence'])
  })
})

describe('mobile-release.yml: Xcode 27', () => {
  it('runs Xcode 27 on the image that has it', () => {
    const jobs = read('mobile-release.yml').split(/^jobs:\n/m)[1].split(/^(?= {2}[\w-]+:\n)/m)
    const job = jobs.find((block) => block.startsWith('  ios:\n'))
    expect(/^ {4}runs-on: (.*)$/m.exec(job)[1]).toBe("${{ startsWith(inputs.xcode_version, '27') && 'xcode-27' || 'macos-26' }}")
  })
})

describe('mobile-release.yml: the Play upload', () => {
  it('names the internal testing track with the input the action reads', () => {
    const upload = step(read('mobile-release.yml'), 'Upload to the internal track')
    const inputs = /^ {8}with:\n((?: {10}.*\n)+)/m.exec(upload)[1]
    expect(inputs).toMatch(/^ {10}tracks: internal$/m)
    // `track` is deprecated, and without either the pinned action releases to production.
    expect(inputs).not.toMatch(/^ {10}track:/m)
    expect(inputs).not.toMatch(/^ {10}[\w]+: .*production/m)
  })
})

describe('the Azure signing steps', () => {
  it('set cache-dependencies: false in every workflow', () => {
    const steps = readdirSync(path.join(root, '.github/workflows')).flatMap((file) =>
      read(file)
        .split(/^(?= {6}- )/m)
        .filter((block) => /^\s+(?:- )?uses: azure\/artifact-signing-action@/im.test(block))
        .map((block) => ({ file, inputs: /^ {8}with:\n((?: {10}.*\n)+)/m.exec(block)?.[1] }))
    )
    expect(steps.length).toBeGreaterThan(0)
    for (const { file, inputs } of steps) expect(inputs, file).toMatch(/^ {10}cache-dependencies: false$/m)
  })
})

describe('the Android signing steps', () => {
  const asked = "(inputs.android_signing == 'auto' || inputs.android_signing == 'keystore')"
  const steps = [
    ['mobile-release.yml', 'Build the app bundle and the APK', "inputs.android_signing == 'keystore'", ['keystore', 'throwaway']],
    ['native-release.yml', 'Build the release APK', asked, ['keystore', 'auto', 'throwaway']]
  ]

  it.each(steps)('%s reads the upload key only when it may sign with it', (file, name, condition) => {
    const block = step(read(file), name)
    for (const secret of ['KEYSTORE_BASE64', 'KEYSTORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD']) {
      expect(block).toContain(`SECRET_${secret}: \${{ ${condition} && secrets.AVATAR_${secret} || '' }}\n`)
    }
  })

  it.skipIf(noBash).each(steps)('%s hands Gradle the signing values and none of the secret copies', (file, name, _, modes) => {
    for (const mode of modes) {
      const run = runStep(read(file), name, {
        env: {
          MODE: mode,
          PUBLISH: 'false',
          SECRET_KEYSTORE_BASE64: Buffer.from('a keystore').toString('base64'),
          SECRET_KEYSTORE_PASSWORD: 'store-password',
          SECRET_KEY_ALIAS: 'upload',
          SECRET_KEY_PASSWORD: 'key-password'
        },
        files: { gradlew: '#!/usr/bin/env bash\nenv | grep -E "^(SECRET_|KEYSTORE_|KEY_)" >> "$LOG"' },
        stubs: { keytool: ':' }
      })
      expect(run.status, run.output).toBe(0)
      const seen = Object.fromEntries(run.log.trim().split('\n').map((line) => line.split(/=(.*)/s).slice(0, 2)))
      expect(Object.keys(seen).sort(), mode).toEqual(['KEYSTORE_PASSWORD', 'KEYSTORE_PATH', 'KEY_ALIAS', 'KEY_PASSWORD'])
      expect(seen.KEY_ALIAS, mode).toBe(mode === 'throwaway' ? 'throwaway' : 'upload')
    }
  })
})

describe('mobile-release.yml: the input check', () => {
  const workflow = read('mobile-release.yml')
  const defaults = { BUILD_NUMBER: '7', IOS_VERSION: '', XCODE_VERSION: '', PLATFORMS: 'both', PLAY_UPLOAD: 'none', TESTFLIGHT_UPLOAD: 'false' }
  const check = (env) => runStep(workflow, 'Check the inputs', { env: { ...defaults, ...env } })

  it('reads the platforms and the uploads', () => {
    const block = step(workflow, 'Check the inputs')
    for (const [name, input] of [['PLATFORMS', 'platforms'], ['PLAY_UPLOAD', 'play_upload'], ['TESTFLIGHT_UPLOAD', 'testflight_upload']]) {
      expect(block).toContain(`${name}: \${{ inputs.${input} }}\n`)
    }
  })

  it.skipIf(noBash)('fails a request to upload an app the run does not build', () => {
    for (const env of [
      { PLATFORMS: 'ios', PLAY_UPLOAD: 'internal-draft' },
      { PLATFORMS: 'ios', PLAY_UPLOAD: 'internal' },
      { PLATFORMS: 'android', TESTFLIGHT_UPLOAD: 'true', IOS_VERSION: '1.1' }
    ]) {
      const run = check(env)
      expect(run.status, JSON.stringify(env)).toBe(1)
      expect(run.output).toContain('::error::')
    }
  })

  it.skipIf(noBash)('needs the version of a TestFlight upload to be given', () => {
    for (const platforms of ['both', 'ios']) {
      const run = check({ PLATFORMS: platforms, TESTFLIGHT_UPLOAD: 'true' })
      expect(run.status, platforms).toBe(1)
      expect(run.output).toContain('ios_version')
    }
  })

  it.skipIf(noBash)('lets the defaults and matching uploads through', () => {
    for (const env of [
      {},
      { PLATFORMS: 'android', PLAY_UPLOAD: 'internal' },
      { PLATFORMS: 'ios', TESTFLIGHT_UPLOAD: 'true', IOS_VERSION: '1.1' },
      { PLATFORMS: 'both', PLAY_UPLOAD: 'internal-draft', TESTFLIGHT_UPLOAD: 'true', IOS_VERSION: '1.1' }
    ]) {
      const run = check(env)
      expect(run.status, `${JSON.stringify(env)} ${run.output}`).toBe(0)
    }
  })
})

it.each(['mobile-release.yml', 'native-release.yml'])('%s looks in the finished apps for files that they carry', (file) => {
  const packer = readFileSync(path.join(root, 'scripts/pack-assets.mjs'), 'utf8')
  const packed = /^const MEDIA = \[(.*)\]$/m.exec(packer)[1].match(/\w+/g)
  const media = read(file).match(/\b(avatars|animations|props|environments)\/[\w./-]+\.\w+/g)
  const { fixtures } = JSON.parse(readFileSync(path.join(root, 'packages/core/src/components/scene/avatar/retiredModels.json'), 'utf8'))
  expect(media).toContain('environments/machine-room-02.glb')
  expect(media).toContain('avatars/vrm/sportwoman.vrm')
  for (const fixture of fixtures) expect(media).not.toContain(fixture)
  for (const name of media) {
    expect(packed, name).toContain(name.split('/')[0])
    expect(existsSync(path.join(root, 'assets', name)), name).toBe(true)
  }
})

it('checks the release APK against the current Android launcher label', () => {
  const strings = readFileSync(path.join(root, 'apps/mobile/android/app/src/main/res/values/strings.xml'), 'utf8')
  const label = /<string name="app_name">([^<]+)<\/string>/.exec(strings)?.[1]
  expect(label).toBeTruthy()
  expect(read('native-release.yml')).toContain(`grep -Fxq "application-label:'${label}'"`)
})
