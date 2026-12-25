import { VRMExpression, VRMExpressionMorphTargetBind, VRMUtils, type VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/Addons.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * The face shapes behind the names the face rig writes, for heads that carry the shape but no expression for it.
 * VRoid heads (Fcl_BRW_Angry and so on) only bind the vowels, the blinks and five whole-face emotions. Character
 * Creator heads (Mouth_Open and so on) come out of the Blender exporter with every expression empty. A left and a
 * right key drive the same shape, so each carries half of it.
 */
const SHAPES: Record<string, Record<string, number>> = {
  browDownLeft: { BRW_Angry: 0.5 },
  browDownRight: { BRW_Angry: 0.5 },
  browInnerUp: { BRW_Sorrow: 1 },
  browOuterUpLeft: { BRW_Surprised: 0.5 },
  browOuterUpRight: { BRW_Surprised: 0.5 },
  eyeWideLeft: { EYE_Surprised: 0.5 },
  eyeWideRight: { EYE_Surprised: 0.5 },
  eyeSquintLeft: { EYE_Sorrow: 0.35 },
  eyeSquintRight: { EYE_Sorrow: 0.35 },
  mouthSmileLeft: { MTH_Fun: 0.5, Mouth_Smile: 0.5 },
  mouthSmileRight: { MTH_Fun: 0.5, Mouth_Smile: 0.5 },
  mouthFrownLeft: { MTH_Sorrow: 0.5, Mouth_Frown: 0.5 },
  mouthFrownRight: { MTH_Sorrow: 0.5, Mouth_Frown: 0.5 },
  aa: { Mouth_Open: 0.8 },
  ih: { Mouth_Widen: 0.7, Mouth_Open: 0.3 },
  ou: { Mouth_Pucker: 0.9 },
  ee: { Mouth_Widen: 0.8, Mouth_Smile: 0.3, Mouth_Open: 0.2 },
  oh: { 'Tight-O': 1 },
  blink: { Eye_Blink: 2 } // at 1 the lids stop half way
}

/** Every face shape that is looked for by its name. */
export const NAMED_SHAPES: ReadonlySet<string> = new Set(Object.values(SHAPES).flatMap((parts) => Object.keys(parts)))

const bindNamedShapes = (gltf: GLTF, vrm: VRM): void => {
  const manager = vrm.expressionManager
  if (!manager) return
  type Named = { extras?: { targetNames?: string[] } }
  const { meshes } = gltf.parser.json as { meshes: (Named & { primitives: Named[] })[] }
  vrm.scene.traverse((node) => {
    const mesh = node as THREE.Mesh
    const at = gltf.parser.associations.get(mesh) as { meshes?: number; primitives?: number } | undefined
    if (at?.meshes === undefined || !mesh.morphTargetInfluences?.length) return
    // Older exporters name the shapes on each primitive; GLTFLoader only reads the names on the mesh
    const { extras, primitives } = meshes[at.meshes]
    const names = (extras?.targetNames ?? primitives[at.primitives ?? 0]?.extras?.targetNames ?? []).map((name) =>
      name.replace(/^.*Fcl_/, '')
    )
    for (const [key, parts] of Object.entries(SHAPES)) {
      for (const [shape, weight] of Object.entries(parts)) {
        const index = names.indexOf(shape)
        if (index < 0) continue
        let expression = manager.getExpression(key)
        if (!expression) manager.registerExpression((expression = new VRMExpression(key)))
        expression.addBind(new VRMExpressionMorphTargetBind({ primitives: [mesh], index, weight }))
      }
    }
  })
}

/** Draws the parts that share a material, a skeleton and a parent in one call. Parts with face shapes stay as they are. */
const mergeParts = (root: THREE.Object3D): void => {
  const groups = new Map<string, THREE.SkinnedMesh[]>()
  root.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh || Array.isArray(mesh.material) || mesh.geometry.morphAttributes.position) return
    const { parent, material, skeleton, renderOrder, visible, layers, geometry } = mesh
    const names = Object.keys(geometry.attributes).sort()
    const key = [parent?.uuid, material.uuid, skeleton.uuid, renderOrder, visible, layers.mask, ...names].join('|')
    groups.set(key, [...(groups.get(key) ?? []), mesh])
  })
  for (const [first, ...rest] of groups.values()) {
    if (rest.length === 0) continue
    const merged = mergeGeometries([first, ...rest].map((mesh) => mesh.geometry))
    if (!merged) continue
    for (const mesh of [first, ...rest]) mesh.geometry.dispose()
    first.geometry = merged
    rest.forEach((mesh) => mesh.removeFromParent())
  }
}

/** Whether an avatar is drawn like a cartoon, in flat colours, rather than shaded like a real thing. */
export const isToonShaded = (root: THREE.Object3D): boolean => {
  let toon = false
  root.traverse((node) => {
    const materials = [(node as THREE.Mesh).material ?? []].flat() as (THREE.Material & { isMToonMaterial?: boolean })[]
    toon ||= materials.some((material) => material.isMToonMaterial)
  })
  return toon
}

/** Makes a loaded VRM quick to draw, and its toon materials show the colours their author chose. */
export const prepareVrm = (gltf: GLTF): void => {
  const vrm = gltf.userData.vrm as VRM | undefined
  if (!vrm) return
  bindNamedShapes(gltf, vrm)
  VRMUtils.removeUnnecessaryVertices(vrm.scene)
  VRMUtils.combineSkeletons(vrm.scene)
  VRMUtils.combineMorphs(vrm)
  mergeParts(vrm.scene)

  const exporter: string = gltf.parser.json.extensions?.VRM?.exporterVersion ?? ''
  vrm.scene.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    // The bounds are those of the standing pose: an avatar that crouched or walked off lost its face and hair
    mesh.frustumCulled = false
    for (const material of [mesh.material].flat()) {
      const toon = material as THREE.Material & { isMToonMaterial?: boolean; emissive: THREE.Color }
      // Parts share materials: one that is no longer tone mapped has had its turn
      if (!toon.isMToonMaterial || !toon.toneMapped) continue
      // Tone mapping greys toon colours, which are meant to be shown as they are
      toon.toneMapped = false
      // VRoid Studio 1.x writes a linear glow into its VRM 0.x files; three-vrm reads that field as gamma
      if (/^VRoid Studio-1\./.test(exporter)) {
        toon.emissive.setRGB(...(toon.emissive.toArray().map((c) => c ** (1 / 2.2)) as [number, number, number]))
      }
    }
  })
}
