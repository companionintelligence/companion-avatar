// Keep the web and proxy release names identical. A release candidate must
// never replace the version consumers get when they request a stable tag.
import { appendFileSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function containerTags({ image, commit, refType, ref, candidate }) {
  if (!/^ghcr\.io\/companionintelligence\/ci-spatial-companion-(webxr|proxy)$/.test(image)) {
    throw Error('Unexpected registry or image')
  }
  if (!/^[0-9a-f]{40}$/.test(commit)) throw Error('Expected the complete Git commit')
  const short = 'sha-' + commit.slice(0, 12)
  const shaTag = image + ':' + short
  let pins = [short]
  if (refType === 'tag') {
    if (ref === candidate.tag && /^v\d+\.\d+\.\d+-rc\.[1-9]\d*$/.test(ref) &&
        ref.startsWith('v' + candidate.version + '-rc.')) {
      pins = [ref]
    } else if (ref === candidate.version || ref === 'v' + candidate.version) {
      pins = [ref, candidate.version, candidate.version.split('.').slice(0, 2).join('.'), 'latest', short]
    } else {
      throw Error('The Git tag differs from the selected candidate or final version')
    }
  } else if (refType !== 'branch') {
    throw Error('Expected a branch or tag')
  }
  return { sha_tag: shaTag, version: pins[0], tags: [...new Set(pins)].map(t => image + ':' + t).join(',') }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { IMAGE_NAME, GITHUB_SHA, GITHUB_REF_TYPE, GITHUB_REF_NAME, GITHUB_OUTPUT } = process.env
  const candidate = JSON.parse(readFileSync(new URL('../release/candidate.json', import.meta.url)))
  const result = containerTags({
    image: IMAGE_NAME, commit: GITHUB_SHA, refType: GITHUB_REF_TYPE, ref: GITHUB_REF_NAME, candidate
  })
  for (const [key, value] of Object.entries(result)) appendFileSync(GITHUB_OUTPUT, key + '=' + value + '\n')
  console.log('Selected image tags', result.tags)
}
