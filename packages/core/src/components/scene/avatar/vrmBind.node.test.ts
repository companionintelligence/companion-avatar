import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { AvatarOptions } from './AvatarOptions'

// A skinned avatar draws right only while its mesh and its skeleton are in the same pose. Aria once
// shipped with an A-pose mesh on a T-pose skeleton: her idle looked nearly normal and every raised arm
// stretched. The same export had two vertices with no weights, which Blender had hung on a stand-in joint
// at the origin: they drew as a spike above her head. Both can be read from the file.
const ASSETS = fileURLToPath(new URL('../../../../../../assets/', import.meta.url))
const SHIPPED_VRMS = Object.values(AvatarOptions)
  .filter((path) => path.endsWith('.vrm'))
  .map((path) => path.slice('/assets/'.length))

interface Gltf {
  nodes: Array<{
    name?: string
    children?: number[]
    matrix?: number[]
    translation?: number[]
    rotation?: number[]
    scale?: number[]
    mesh?: number
    skin?: number
  }>
  meshes: Array<{ primitives: Array<{ attributes: Record<string, number> }> }>
  skins: Array<{ joints: number[]; inverseBindMatrices: number }>
  accessors: Array<{
    bufferView: number
    byteOffset?: number
    componentType: number
    count: number
    type: 'VEC3' | 'VEC4' | 'MAT4'
    normalized?: boolean
    sparse?: unknown
  }>
  bufferViews: Array<{ byteOffset?: number; byteStride?: number }>
  extensions: {
    VRM?: { humanoid: { humanBones: Array<{ bone: string; node: number }> } }
    VRMC_vrm?: { humanoid: { humanBones: Record<string, { node: number }> } }
  }
}

const COMPONENTS: Record<number, { size: number; max: number; read: (data: Buffer, at: number) => number }> = {
  5121: { size: 1, max: 255, read: (data, at) => data.readUInt8(at) },
  5123: { size: 2, max: 65535, read: (data, at) => data.readUInt16LE(at) },
  5126: { size: 4, max: 1, read: (data, at) => data.readFloatLE(at) }
}
const WIDTHS = { VEC3: 3, VEC4: 4, MAT4: 16 }

/** A binary glTF's JSON, and a reader for its accessors. Nothing read here is sparse. */
const readGlb = (file: string) => {
  const data = readFileSync(file)
  const jsonLength = data.readUInt32LE(12)
  const gltf = JSON.parse(data.toString('utf8', 20, 20 + jsonLength)) as Gltf
  const binary = data.subarray(28 + jsonLength)
  const elements = (index: number): number[][] => {
    const accessor = gltf.accessors[index]
    if (accessor.sparse) throw new Error(`accessor ${index} is sparse`)
    const view = gltf.bufferViews[accessor.bufferView]
    const { size, max, read } = COMPONENTS[accessor.componentType]
    const width = WIDTHS[accessor.type]
    const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    const stride = view.byteStride ?? size * width
    const divisor = accessor.normalized ? max : 1
    return Array.from({ length: accessor.count }, (_, i) =>
      Array.from({ length: width }, (_, k) => read(binary, start + i * stride + k * size) / divisor)
    )
  }
  return { gltf, elements }
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

/**
 * What the file's skinning says at rest: the weighted joints that no humanoid bone carries, and for each
 * hand how far its vertices are from the hand bone, as a median in forearm lengths.
 */
const inspectBind = (file: string) => {
  const { gltf, elements } = readGlb(file)
  const parentOf = new Map<number, number>()
  gltf.nodes.forEach((node, i) => node.children?.forEach((child) => parentOf.set(child, i)))

  const worlds = new Map<number, Matrix4>()
  const worldOf = (i: number): Matrix4 => {
    const known = worlds.get(i)
    if (known) return known
    const node = gltf.nodes[i]
    const local = node.matrix
      ? new Matrix4().fromArray(node.matrix)
      : new Matrix4().compose(
          new Vector3().fromArray(node.translation ?? [0, 0, 0]),
          new Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
          new Vector3().fromArray(node.scale ?? [1, 1, 1])
        )
    const parent = parentOf.get(i)
    const world = parent === undefined ? local : worldOf(parent).clone().multiply(local)
    worlds.set(i, world)
    return world
  }
  const positionOf = (i: number) => new Vector3().setFromMatrixPosition(worldOf(i))
  const isUnder = (node: number, tops: Set<number>): boolean => {
    for (let i: number | undefined = node; i !== undefined; i = parentOf.get(i)) if (tops.has(i)) return true
    return false
  }

  const { VRM, VRMC_vrm } = gltf.extensions
  const humanoid = new Map<string, number>(
    VRMC_vrm
      ? Object.entries(VRMC_vrm.humanoid.humanBones).map(([bone, { node }]) => [bone, node])
      : VRM!.humanoid.humanBones.map(({ bone, node }) => [bone, node])
  )
  const bones = new Set(humanoid.values())

  const loose = new Set<string>()
  const reach = { left: [] as number[], right: [] as number[] }
  for (const node of gltf.nodes) {
    if (node.mesh === undefined || node.skin === undefined) continue
    const skin = gltf.skins[node.skin]
    const inverse = elements(skin.inverseBindMatrices)
    const matrices = skin.joints.map((joint, j) => worldOf(joint).clone().multiply(new Matrix4().fromArray(inverse[j])))

    // Submeshes often share one vertex buffer (96 of them on one of these avatars): read each buffer once
    const buffers = new Map(
      gltf.meshes[node.mesh].primitives.map(({ attributes }) => [
        `${attributes.POSITION},${attributes.JOINTS_0},${attributes.WEIGHTS_0}`,
        attributes
      ])
    )
    for (const attributes of buffers.values()) {
      const positions = elements(attributes.POSITION)
      const joints = elements(attributes.JOINTS_0)
      const weights = elements(attributes.WEIGHTS_0)

      weights.forEach((weight, v) => {
        weight.forEach((w, k) => {
          const joint = skin.joints[joints[v][k]]
          if (w > 0 && !isUnder(joint, bones)) loose.add(gltf.nodes[joint].name ?? String(joint))
        })
      })

      for (const side of ['left', 'right'] as const) {
        const hand = humanoid.get(`${side}Hand`)!
        const wrist = positionOf(hand)
        const forearm = wrist.distanceTo(positionOf(humanoid.get(`${side}LowerArm`)!))
        const ofHand = new Set([hand])
        positions.forEach((position, v) => {
          const heaviest = weights[v].indexOf(Math.max(...weights[v]))
          if (!isUnder(skin.joints[joints[v][heaviest]], ofHand)) return
          // Where the vertex draws with every joint at rest.
          const drawn = new Vector3()
          weights[v].forEach((w, k) => {
            if (w > 0) drawn.addScaledVector(new Vector3().fromArray(position).applyMatrix4(matrices[joints[v][k]]), w)
          })
          reach[side].push(drawn.distanceTo(wrist) / forearm)
        })
      }
    }
  }
  return { loose: [...loose], left: median(reach.left), right: median(reach.right) }
}

describe('the shipped VRMs are bound in one pose', () => {
  // A hand and its fingers sit within a forearm's length of the wrist: 0.45 to 0.9 of one across the
  // avatars as shipped, and 1.7 on the Aria export whose mesh was left in the A-pose.
  it.each(SHIPPED_VRMS)('%s', (file) => {
    const { loose, left, right } = inspectBind(`${ASSETS}${file}`)
    expect(loose).toEqual([])
    expect(left).toBeLessThan(1.25)
    expect(right).toBeLessThan(1.25)
  })
})
