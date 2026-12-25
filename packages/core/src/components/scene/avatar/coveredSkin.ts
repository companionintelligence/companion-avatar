import * as THREE from 'three'

/**
 * Many avatars keep their skin under their clothes, and in a lively movement it came through them: Aria's leg through
 * her dress as she set off, the thighs of Rowan and Marco through their shorts, and the arms of Ready Player Me people
 * through their jackets. In shorts and sleeves nobody sees that skin, so it is left out when the file has been read.
 * A dress swings and lifts, and shows more of the legs. They stay whole, and are drawn as if they stood behind it.
 * The files stay as they are. The one of Rowan says that it must not be changed.
 */

/** Aria's dress and the skin under it, by the names of their materials. */
const DRESS = { cloth: /^\.HG_Dress_1$/, skin: /^\.Human$/ }
/** How much farther back the legs under it are drawn, in metres. With 6 cm they still came through at times. */
const FARTHER = 0.1

/** The shorts of Rowan and Marco. */
const SHORTS = { cloth: /N00_001_01_Bottoms_01_CLOTH/, skin: /Body_00_SKIN/ }
const LEGS = /_(Hips|[LR]_(Upper|Lower)Leg)$/
/** One can look in from under their hems. That far above, in metres, the legs stay. */
const SEEN_UNDER_A_HEM = 0.15

/** A sleeve hides an arm down to the last third of the forearm (see addTwistJoints in scripts/rpm-hd.mjs). */
const SLEEVED = /^(Left|Right)(Arm|ArmTwist[12]|ForeArm|ForeArmTwist1)$/
const UPPER_ARM = /^(Left|Right)Arm$/
const WRIST = /^(Left|Right)ForeArmTwist2$/

type Part = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material>

/** The bone that a point of a mesh follows most. */
const boneOf = ({ geometry: { attributes }, skeleton }: Part, point: number): string => {
  const shares = [0, 1, 2, 3].map((n) => attributes.skinWeight.getComponent(point, n))
  return skeleton.bones[attributes.skinIndex.getComponent(point, shares.indexOf(Math.max(...shares)))].name
}
const heightOf = ({ geometry }: Part, point: number) => geometry.attributes.position.getY(point)
const pointsOf = ({ geometry }: Part): number[] => [...new Set(geometry.index!.array)]
const hangsOn = (part: Part | undefined, bone: RegExp) =>
  !!part && pointsOf(part).some((point) => bone.test(boneOf(part, point)))

/** Takes out the triangles that have all three corners in what is hidden. */
const leaveOut = (part: Part, isHidden: (point: number) => boolean) => {
  const index = part.geometry.index!
  const hidden = new Set(pointsOf(part).filter(isHidden))
  const isSeen = (first: number) => [0, 1, 2].some((n) => !hidden.has(index.array[first + n]))
  const kept = index.array.filter((_, i) => isSeen(i - (i % 3)))
  part.geometry.setIndex(new THREE.BufferAttribute(kept, 1))
}

/**
 * Draws the legs above a hem as if they stood farther back. They keep their place in the picture, their light and their
 * shadow, and the dress hides them where they come through it. In the file the arms are stretched out, so the legs are
 * all there is below 1 m. The WebGPU trial takes no change to a shader: there they still come through.
 */
const drawFartherBack = (material: THREE.Material, hem: number) => {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.hem = { value: hem }
    shader.vertexShader = `uniform float hem;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      if ( position.y > hem && position.y < 1.0 ) {
        float farther = ${FARTHER} * smoothstep( hem, hem + 0.03, position.y );
        vec4 back = projectionMatrix * vec4( mvPosition.xy, mvPosition.z - farther, 1.0 );
        gl_Position.z = back.z / back.w * gl_Position.w;
      }`
    )
  }
}

export const keepSkinCovered = (root: THREE.Object3D): void => {
  const parts: Part[] = []
  root.traverse((node) => {
    const part = node as Part
    if (part.isSkinnedMesh && part.geometry.index && !Array.isArray(part.material)) parts.push(part)
  })
  /** The skin under a garment that is open at the bottom, and how high that is. */
  const under = ({ cloth, skin }: { cloth: RegExp; skin: RegExp }) => {
    const garment = parts.find(({ material }) => cloth.test(material.name))
    if (!garment) return []
    const hem = Math.min(...pointsOf(garment).map((point) => heightOf(garment, point)))
    return parts.filter(({ material }) => skin.test(material.name)).map((part) => ({ part, hem }))
  }

  for (const { part, hem } of under(DRESS)) drawFartherBack(part.material, hem)
  for (const { part, hem } of under(SHORTS)) {
    leaveOut(part, (point) => heightOf(part, point) > hem + SEEN_UNDER_A_HEM && LEGS.test(boneOf(part, point)))
  }
  const body = parts.find(({ name }) => name === 'Wolf3D_Body')
  const top = parts.find(({ name }) => name === 'Wolf3D_Outfit_Top')
  // Some wear short sleeves, and from Tess the Avatar Creator has already taken what her costume hides
  if (hangsOn(body, UPPER_ARM) && hangsOn(top, WRIST)) leaveOut(body!, (point) => SLEEVED.test(boneOf(body!, point)))
}
