import type { Material, ShaderMaterial } from 'three'

const BY_EVERY_LIGHT = 'getDiffuse( material, shading, directLight.color )'
const BY_ANGLE =
  'getDiffuse( material, shading, directLight.color * mix( 1.0, pow2( 0.5 * dotNL + 0.5 ), angleCounts ) )'

/**
 * 1, or 0 where the only lamp is set to show a drawn avatar as it was painted, whichever way it turns. Its materials read
 * this one value, so it can change while they are on screen.
 */
export const angleCounts = { value: 1 }

/**
 * A drawn (MToon) material adds up every light in full, even one that shines on the avatar’s back: the sun in
 * a room’s window burns face and clothes out. With this, a light counts by how far in front of a spot it is:
 * softer than on real skin, so that a drawn face keeps its flat look, and nothing at all from behind.
 */
export const lightByAngle = (materials: Material[] = []) => {
  for (const material of materials as ShaderMaterial[]) {
    if (!material.fragmentShader?.includes(BY_EVERY_LIGHT)) continue
    material.uniforms.angleCounts = angleCounts
    material.fragmentShader =
      'uniform float angleCounts;\n' + material.fragmentShader.replaceAll(BY_EVERY_LIGHT, BY_ANGLE)
    material.needsUpdate = true
  }
}
