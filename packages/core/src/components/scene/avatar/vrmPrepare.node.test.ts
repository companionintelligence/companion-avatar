import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { VRMLoaderPlugin, type VRM } from '@pixiv/three-vrm'
import { Material, Mesh, Texture, Vector3, type Color, type SkinnedMesh } from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/Addons.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { describe, expect, it } from 'vitest'

import { isToonShaded, prepareVrm } from './vrmPrepare'

// The VRMs that ship, loaded as the app loads them, but with blank pictures: node cannot decode real ones
const AVATARS = fileURLToPath(new URL('../../../../../../assets/avatars/', import.meta.url))

const load = async (file: string): Promise<GLTF> => {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register((parser) => new VRMLoaderPlugin(parser))
  // The loader has a plugin of this name, which looks at WebP pictures and needs a browser for it
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: () => Promise.resolve(new Texture()) }))
  return loader.parseAsync(new Uint8Array(readFileSync(AVATARS + file)).buffer, '')
}

const meshesOf = (gltf: GLTF): SkinnedMesh[] => {
  const meshes: SkinnedMesh[] = []
  gltf.scene.updateMatrixWorld(true)
  gltf.scene.traverse((node) => {
    if ((node as Mesh).isMesh) meshes.push(node as SkinnedMesh)
  })
  return meshes
}
const trianglesOf = (gltf: GLTF) => meshesOf(gltf).reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0)
const materialsOf = (gltf: GLTF) => [...new Set(meshesOf(gltf).flatMap((mesh) => mesh.material as Material | Material[]))]
const vrmOf = (gltf: GLTF) => gltf.userData.vrm as VRM

/** Where every corner of every triangle is, summed: the same before and after if nothing was lost or moved. */
const cornersOf = (gltf: GLTF): { sum: Vector3; low: Vector3; high: Vector3 } => {
  const sum = new Vector3()
  const low = new Vector3(Infinity, Infinity, Infinity)
  const high = low.clone().negate()
  const corner = new Vector3()
  for (const mesh of meshesOf(gltf)) {
    for (const i of mesh.geometry.index!.array) {
      mesh.getVertexPosition(i, corner).applyMatrix4(mesh.matrixWorld)
      sum.add(corner)
      low.min(corner)
      high.max(corner)
    }
  }
  return { sum, low, high }
}

/** How far the expression moves the vertex that it moves most, in metres. */
const reach = (gltf: GLTF, expression: string): number => {
  const manager = vrmOf(gltf).expressionManager!
  const meshes = meshesOf(gltf).filter((mesh) => mesh.morphTargetInfluences?.length)
  const places = () =>
    meshes.flatMap((mesh) =>
      Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()))
    )
  manager.setValue(expression, 0)
  manager.update()
  const before = places()
  manager.setValue(expression, 1)
  manager.update()
  const after = places()
  manager.setValue(expression, 0)
  manager.update()
  return Math.max(...before.map((place, i) => place.distanceTo(after[i])))
}

describe('prepareVrm', () => {
  it.each([
    ['vrm/casualman.vrm', 13, 13],
    ['vrm/erik.vrm', 2, 2],
    ['vrm/kenji.vrm', 93, 19],
    ['vrm/maya.vrm', 31, 9]
  ])(
    '%s: takes %i draws as it comes and %i once prepared, with every triangle where it was',
    async (file, drawsBefore, drawsAfter) => {
      const [plain, prepared] = await Promise.all([load(file), load(file)])
      prepareVrm(prepared)
      expect(meshesOf(plain)).toHaveLength(drawsBefore)
      expect(meshesOf(prepared)).toHaveLength(drawsAfter)
      expect(trianglesOf(prepared)).toBe(trianglesOf(plain))
      const [before, after] = [cornersOf(plain), cornersOf(prepared)]
      expect(after.sum.distanceTo(before.sum) / trianglesOf(plain)).toBeLessThan(1e-6)
      expect(after.low.distanceTo(before.low)).toBeLessThan(1e-5)
      expect(after.high.distanceTo(before.high)).toBeLessThan(1e-5)
    },
    20_000
  )

  it('lets Erik blink, talk, smile and frown: his file has the shapes but empty expressions', async () => {
    const [plain, erik] = await Promise.all([load('vrm/erik.vrm'), load('vrm/erik.vrm')])
    prepareVrm(erik)
    for (const name of ['aa', 'ih', 'ou', 'ee', 'oh', 'blink']) {
      expect(reach(plain, name), `${name} before`).toBe(0)
      expect(reach(erik, name), name).toBeGreaterThan(0.002)
    }
    expect(reach(erik, 'mouthSmileLeft')).toBeGreaterThan(0.001)
    expect(reach(erik, 'mouthFrownRight')).toBeGreaterThan(0.001)
  })

  it('gives a VRoid head brows, and keeps the vowels and blinks its author bound', async () => {
    const [plain, prepared] = await Promise.all([load('vrm/kenji.vrm'), load('vrm/kenji.vrm')])
    prepareVrm(prepared)
    for (const name of ['aa', 'ih', 'ou', 'ee', 'oh', 'blink']) {
      expect(reach(prepared, name), name).toBeCloseTo(reach(plain, name), 5)
    }
    for (const name of ['browInnerUp', 'browDownLeft', 'browOuterUpRight', 'eyeWideLeft', 'mouthSmileLeft']) {
      expect(reach(prepared, name), name).toBeGreaterThan(0.0005)
    }
  })

  it('shows toon colours as they are, and leaves other materials to the tone mapping', async () => {
    const [kenji, maya] = await Promise.all([load('vrm/kenji.vrm'), load('vrm/maya.vrm')])
    prepareVrm(kenji)
    prepareVrm(maya)
    const toneMapped = (gltf: GLTF, toon: boolean) =>
      materialsOf(gltf)
        .filter((material) => Boolean((material as Material & { isMToonMaterial?: boolean }).isMToonMaterial) === toon)
        .map((material) => material.toneMapped)
    expect(toneMapped(kenji, true).length).toBeGreaterThan(0)
    expect(new Set(toneMapped(kenji, true))).toEqual(new Set([false]))
    expect(toneMapped(maya, false).length).toBeGreaterThan(0)
    expect(new Set(toneMapped(maya, false))).toEqual(new Set([true]))
  })

  it('corrects the glow of a VRoid Studio 1.x file once, however many parts share the material', async () => {
    const glow = (gltf: GLTF) =>
      new Map(materialsOf(gltf).map((material) => [material.name, (material as Material & { emissive: Color }).emissive.clone()]))
    const [plain, prepared] = await Promise.all([load('vrm/casualman.vrm'), load('vrm/casualman.vrm')])
    prepareVrm(prepared)
    const before = glow(plain)
    let glowing = 0
    for (const [name, after] of glow(prepared)) {
      const expected = before.get(name)!
      if (expected.r > 0 && expected.r < 1) glowing++
      expect(after.r).toBeCloseTo(expected.r ** (1 / 2.2), 5)
    }
    expect(glowing).toBeGreaterThan(0)
  })

  it('leaves a model that is not a VRM alone', () => {
    expect(() => prepareVrm({ userData: {} } as GLTF)).not.toThrow()
  })
})

describe('isToonShaded', () => {
  it.each([
    ['vrm/kenji.vrm', true],
    ['vrm/workboy.vrm', true],
    ['humgen-aria-03.vrm', false],
    ['25-1-3_CI_model_male_Greg.hd.glb', false]
  ])('%s: %s, so the machine room gives it the light it needs', async (file, toon) => {
    expect(isToonShaded((await load(file)).scene)).toBe(toon)
  })
})
