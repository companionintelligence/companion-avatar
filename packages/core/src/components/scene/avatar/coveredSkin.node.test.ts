import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  Material,
  ShaderLib,
  Texture,
  type Mesh,
  type SkinnedMesh,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer
} from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/Addons.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { describe, expect, it } from 'vitest'

import { AvatarOptions } from './AvatarOptions'
import { keepSkinCovered } from './coveredSkin'

// The avatars that ship, with blank pictures: node cannot decode real ones
const ASSETS = fileURLToPath(new URL('../../../../../../assets', import.meta.url))
const load = async (path: string): Promise<GLTF> => {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: () => Promise.resolve(new Texture()) }))
  return loader.parseAsync(new Uint8Array(readFileSync(ASSETS + path.replace('/assets', ''))).buffer, '')
}

const partsOf = ({ scene }: GLTF) => {
  const parts: SkinnedMesh[] = []
  scene.traverse((node) => {
    if ((node as Mesh).isMesh) parts.push(node as SkinnedMesh)
  })
  return parts
}
/** How many triangles each part has, by its name. */
const countOf = (gltf: GLTF) =>
  Object.fromEntries(partsOf(gltf).map(({ name, geometry }) => [name, geometry.index!.count / 3]))
/** How high above the floor the corners of the parts of a material are, from the lowest up. */
const heightsOf = (gltf: GLTF, material: RegExp) =>
  partsOf(gltf)
    .filter((part) => material.test((part.material as Material).name))
    .flatMap(({ geometry: { index, attributes } }) => [...index!.array].map((point) => attributes.position.getY(point)))
    .sort((a, b) => a - b)

/** What is left out: the legs in shorts, and both arms in the sleeves of a jacket. Counted in triangles. */
const LEFT_OUT: Record<string, [part: string, triangles: number]> = {
  Rowan: ['Body_(merged)', 418],
  Marco: ['Body_(merged)baked', 418],
  Ash: ['Wolf3D_Body', 1274],
  Cara: ['Wolf3D_Body', 1274],
  Greg: ['Wolf3D_Body', 1216],
  Brit: ['Wolf3D_Body', 1274],
  Courtney: ['Wolf3D_Body', 1270],
  Noor: ['Wolf3D_Body', 1216],
  'Liam in silver': ['Wolf3D_Body', 1216],
  Shanee: ['Wolf3D_Body', 1274]
}

describe('keepSkinCovered', () => {
  // Without those that hold only their colours or their cloth, and take the rest from one of the others
  const partial = /companion-(coral|violet|amber)|(rust|plum|navy|blue)-\d+/
  const models = Object.entries(AvatarOptions).filter(([, path]) => !partial.test(path))
  it.each(models)('%s', async (name, path) => {
    const gltf = await load(path)
    const before = countOf(gltf)
    keepSkinCovered(gltf.scene)
    const after = countOf(gltf)
    const less = Object.keys(before)
      .map((part) => [part, before[part] - after[part]] as const)
      .filter(([, triangles]) => triangles > 0)
    expect(less).toEqual(LEFT_OUT[name] ? [LEFT_OUT[name]] : [])
  })

  it.each(['Rowan', 'Marco'] as const)('keeps the legs of %s where one can look in under the hem', async (name) => {
    const gltf = await load(AvatarOptions[name])
    keepSkinCovered(gltf.scene)
    const hips = 1.1
    const [hem] = heightsOf(gltf, /Bottoms/)
    const highest = heightsOf(gltf, /Body_00_SKIN/).findLast((height) => height < hips)! - hem
    expect(highest).toBeGreaterThan(0.15)
    expect(highest).toBeLessThan(0.26)
  })

  it('draws only the legs of Aria farther back, from the hem of her dress up', async () => {
    const gltf = await load(AvatarOptions.Aria)
    const { onBeforeCompile } = new Material()
    keepSkinCovered(gltf.scene)
    const changed = partsOf(gltf).filter(({ material }) => (material as Material).onBeforeCompile !== onBeforeCompile)
    expect(changed.map(({ name }) => name)).toEqual(['Aria_Body_1'])

    const uniforms: Record<string, { value: number }> = {}
    const shader = { uniforms, vertexShader: ShaderLib.physical.vertexShader }
    const material = changed[0].material as Material
    material.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, {} as WebGLRenderer)
    expect(shader.uniforms.hem.value).toBeCloseTo(heightsOf(gltf, /HG_Dress/)[0])
    expect(shader.vertexShader).toMatch(/#include <project_vertex>\s+if \( position\.y > hem/)
    // The hands are no lower than this, so they are left as they are
    const skin = heightsOf(gltf, /^\.Human$/)
    expect(skin.some((height) => height > 0.75 && height < 1.3)).toBe(false)
  })
})
