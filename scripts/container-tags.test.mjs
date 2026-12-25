import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { containerTags } from './container-tags.mjs'

const candidate = { version: '1.2.0', tag: 'v1.2.0-rc.1' }
const commit = 'ab'.repeat(20)
for (const [app, workflow] of [['webxr','docker-publish'],['proxy','publish-proxy']]) {
  const image = 'ghcr.io/companionintelligence/ci-spatial-companion-' + app
  const tags = (ref, refType = 'tag') => containerTags({ candidate, image, commit, refType, ref })
  it(app+' limits a candidate to its exact tag, leaving stable aliases alone', () => {
    expect(tags(candidate.tag).tags).toBe(image + ':' + candidate.tag)
    expect(tags(candidate.tag).version).toBe(candidate.tag)
    expect(tags('main', 'branch').tags).toBe(image + ':sha-' + commit.slice(0, 12))
    expect(tags('v1.2.0').tags.split(',')).toContain(image + ':latest')
    for (const ref of ['v1.2.0-rc.2', 'v1.0.0', 'latest', 'v1.2.0\ninjected']) expect(()=>tags(ref)).toThrow()
  })
  it(app+' requires an explicit publication dispatch and records digest pins', () => {
    const source = readFileSync(new URL('../.github/workflows/'+workflow+'.yml', import.meta.url),'utf8')
    expect(source).toContain('default: false')
    expect(source).toContain('node scripts/container-tags.mjs')
    expect(source).toContain('steps.push.outputs.digest')
    const writeSteps=source.split(/^      - name: /m).filter(step=>/push: true|docker login/.test(step))
    expect(writeSteps.length).toBe(2)
    for (const step of writeSteps) expect(step).toContain("if: github.event_name == 'workflow_dispatch' && inputs.publish")
  })
}
