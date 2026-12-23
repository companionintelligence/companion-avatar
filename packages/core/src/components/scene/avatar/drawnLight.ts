import type { Material, ShaderMaterial } from 'three'

const BY_EVERY_LIGHT = 'getDiffuse( material, shading, directLight.color )'
const BY_ANGLE = 'getDiffuse( material, shading, directLight.color * smoothstep( -1.0, 1.0, dotNL ) )'

/**
 * A drawn (MToon) material adds up every light in full, even one that shines on the avatar’s back: the sun in
 * a room’s window burns face and clothes out. With this, a light counts by how far in front of a spot it is.
 */
export const lightByAngle = (materials: Material[] = []) => {
  for (const material of materials as ShaderMaterial[]) {
    if (!material.fragmentShader?.includes(BY_EVERY_LIGHT)) continue
    material.fragmentShader = material.fragmentShader.replaceAll(BY_EVERY_LIGHT, BY_ANGLE)
    material.needsUpdate = true
  }
}
