import { readFileSync } from 'node:fs'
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
    ['mobile-release.yml', { android_signing: 'throwaway', play_upload: 'none', ios_signing: 'unsigned', testflight_upload: 'false' }],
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
