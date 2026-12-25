import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

import { readRig, vrmBoneOf, type Joint, type MotionRig } from './joints'

/** Bodies and clips read from the shipped files, for tests in Node, where textures cannot load. */
const ASSETS = fileURLToPath(new URL('../../../../assets/', import.meta.url))

interface Gltf {
  meshes: { weights?: number[]; primitives: { material?: number; targets?: object[] }[] }[]
  nodes: { extensions?: object }[]
  extensionsUsed?: string[]
  extensions?: {
    VRM?: { humanoid: { humanBones: { bone: string; node: number }[] } }
    VRMC_vrm?: { humanoid: { humanBones: Record<string, { node: number }> } }
  }
}

const parse = (bytes: Buffer) =>
  new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(new Uint8Array(bytes).buffer as ArrayBuffer, '')

/** A model as the app loads it, but for its materials and the shapes of its face. */
export async function loadBody(file: string): Promise<{ root: Object3D; rig: MotionRig }> {
  const bytes = readFileSync(ASSETS + file)
  const end = 20 + bytes.readUInt32LE(12)
  const { extensions, ...gltf } = JSON.parse(bytes.toString('utf8', 20, end)) as Gltf
  for (const mesh of gltf.meshes) {
    delete mesh.weights
    for (const primitive of mesh.primitives) {
      delete primitive.material
      delete primitive.targets
    }
  }
  for (const node of gltf.nodes) delete node.extensions
  const plain = { materials: [], textures: [], images: [], samplers: [], animations: [] }
  const needed = gltf.extensionsUsed?.filter((name) => /meshopt|quantization/.test(name))
  const text = JSON.stringify({ ...gltf, ...plain, extensionsUsed: needed, extensionsRequired: needed })
  const json = Buffer.from(text.padEnd(Math.ceil(Buffer.byteLength(text) / 4) * 4))
  const head = Buffer.from(bytes.subarray(0, 20))
  head.writeUInt32LE(20 + json.length + bytes.length - end, 8)
  head.writeUInt32LE(json.length, 12)
  const { scene: root, parser } = await parse(Buffer.concat([head, json, bytes.subarray(end)]))

  const { VRM, VRMC_vrm } = extensions ?? {}
  const named = [
    ...(VRM?.humanoid.humanBones ?? []).map(({ bone, node }) => [bone, node] as const),
    ...Object.entries(VRMC_vrm?.humanoid.humanBones ?? {}).map(([bone, { node }]) => [bone, node] as const)
  ]
  const bones = new Map<string, Object3D>()
  for (const [bone, node] of named)
    if (node >= 0) bones.set(bone, (await parser.getDependency('node', node)) as Object3D)
  // three-vrm turns a VRM 0.x model round after it loads.
  if (VRM) root.rotation.y = Math.PI
  root.updateMatrixWorld(true)
  const rig = readRig(root, { find: bones.size ? (joint: Joint) => bones.get(vrmBoneOf(joint)) : undefined })
  if (!rig) throw Error(`${file} has no skeleton to move`)
  return { root, rig }
}

export const loadClips = (file: string) => parse(readFileSync(ASSETS + file))

/** Chance that comes out the same every time, so that a test which passes goes on passing. */
export const seeded = (seed: number) => () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647
