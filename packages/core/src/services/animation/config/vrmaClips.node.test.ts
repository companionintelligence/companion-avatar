import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { VRMA_CLIPS, getGreetClip, getIdleClip } from './animationClips'

const ASSETS = fileURLToPath(new URL('../../../../../../assets/', import.meta.url))

interface Gltf {
  nodes: { translation?: number[]; children?: number[] }[]
  animations: { channels: { sampler: number; target: { node?: number; path: string } }[]; samplers: { output: number }[] }[]
  accessors: { bufferView: number; byteOffset?: number }[]
  bufferViews: { byteOffset?: number }[]
  extensions: { VRMC_vrm_animation: { humanoid: { humanBones: { hips: { node: number } } } } }
}

/** How high the hips of a VRMA file are when it starts, as a share of their height at rest. */
const hipsAtStart = (url: string): number => {
  const bytes = readFileSync(`${ASSETS}${url.slice('/assets/'.length)}`)
  const jsonLength = bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength)) as Gltf
  const hips = gltf.extensions.VRMC_vrm_animation.humanoid.humanBones.hips.node
  let rest = 0
  for (let node = hips; node >= 0; node = gltf.nodes.findIndex(({ children }) => children?.includes(node))) {
    rest += gltf.nodes[node].translation?.[1] ?? 0
  }
  const [{ channels, samplers }] = gltf.animations
  const channel = channels.find(({ target }) => target.node === hips && target.path === 'translation')!
  const accessor = gltf.accessors[samplers[channel.sampler].output]
  const start = 28 + jsonLength + (gltf.bufferViews[accessor.bufferView].byteOffset ?? 0) + (accessor.byteOffset ?? 0)
  return bytes.readFloatLE(start + 4) / rest
}

describe('the clips of the VRM avatars', () => {
  it('greet and idle standing up: the camera is on the face from the first frame', () => {
    expect(hipsAtStart(getGreetClip(VRMA_CLIPS).path)).toBeGreaterThan(0.9)
    expect(hipsAtStart(getIdleClip(VRMA_CLIPS).path)).toBeGreaterThan(0.9)
    expect(hipsAtStart(VRMA_CLIPS.surprise_greet.path)).toBeLessThan(0.5)
  })
})
