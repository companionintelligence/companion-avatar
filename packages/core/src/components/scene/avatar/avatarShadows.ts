import type * as THREE from 'three'

/**
 * Opts an avatar's meshes into shadows: they cast, and receive only where the device draws
 * self-shadows cleanly. Both flags are written every time, because a loaded scene is cached.
 */
export const setAvatarShadows = (avatar: THREE.Object3D, selfShadows: boolean) => {
  avatar.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (mesh.isMesh) {
      mesh.castShadow = true
      mesh.receiveShadow = selfShadows
    }
  })
}
