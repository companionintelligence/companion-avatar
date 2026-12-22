import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Bone, Group, Matrix4, Object3D, PropertyBinding } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

import { readRig, vrmBoneOf, type Joint, type MotionRig } from './joints'

/** Skeletons and clips read from the shipped files, for tests in Node, where textures cannot load. */
const ASSETS = fileURLToPath(new URL('../../../../assets/', import.meta.url))

interface Gltf {
  nodes: {
    name?: string
    children?: number[]
    matrix?: number[]
    translation?: number[]
    rotation?: number[]
    scale?: number[]
  }[]
  scene?: number
  scenes: { nodes: number[] }[]
  skins?: { joints: number[] }[]
  extensions?: {
    VRM?: { humanoid: { humanBones: { bone: string; node: number }[] } }
    VRMC_vrm?: { humanoid: { humanBones: Record<string, { node: number }> } }
  }
}

/** A model's nodes as GLTFLoader builds them, without its meshes. */
export function loadSkeleton(file: string): { root: Group; rig: MotionRig } {
  const bytes = readFileSync(ASSETS + file)
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as Gltf
  const joints = new Set((gltf.skins ?? []).flatMap((skin) => skin.joints))
  const nodes = gltf.nodes.map((definition, index) => {
    const node = joints.has(index) ? new Bone() : new Object3D()
    node.name = PropertyBinding.sanitizeNodeName(definition.name ?? '')
    if (definition.matrix)
      new Matrix4().fromArray(definition.matrix).decompose(node.position, node.quaternion, node.scale)
    else {
      if (definition.translation) node.position.fromArray(definition.translation)
      if (definition.rotation) node.quaternion.fromArray(definition.rotation)
      if (definition.scale) node.scale.fromArray(definition.scale)
    }
    return node
  })
  gltf.nodes.forEach((definition, index) =>
    definition.children?.forEach((child) => nodes[index].add(nodes[child]))
  )
  const root = new Group()
  for (const index of gltf.scenes[gltf.scene ?? 0].nodes) root.add(nodes[index])

  const { VRM, VRMC_vrm } = gltf.extensions ?? {}
  const bones = new Map<string, Object3D>()
  for (const { bone, node } of VRM?.humanoid.humanBones ?? []) if (node >= 0) bones.set(bone, nodes[node])
  for (const [bone, { node }] of Object.entries(VRMC_vrm?.humanoid.humanBones ?? {}))
    bones.set(bone, nodes[node])
  // three-vrm turns a VRM 0.x model round after it loads.
  if (VRM) root.rotation.y = Math.PI
  const find = bones.size ? (joint: Joint) => bones.get(vrmBoneOf(joint)) : undefined
  const rig = readRig(root, { find })
  if (!rig) throw Error(`${file} has no skeleton to move`)
  return { root, rig }
}

export async function loadClips(file: string) {
  const bytes = readFileSync(ASSETS + file)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  return loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    ''
  )
}
