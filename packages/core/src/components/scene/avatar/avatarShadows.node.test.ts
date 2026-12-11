import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { setAvatarShadows } from './avatarShadows'

/** A loaded avatar in outline: meshes at two depths, and a bone between them. */
const avatar = () => {
  const root = new THREE.Group()
  const bone = new THREE.Bone()
  const head = new THREE.Mesh()
  const body = new THREE.SkinnedMesh()
  root.add(body, bone)
  bone.add(head)
  return { root, meshes: [head, body] }
}

const flags = (meshes: THREE.Mesh[]) => meshes.map((mesh) => [mesh.castShadow, mesh.receiveShadow])

describe('avatar shadows', () => {
  it('casts without shading itself, even on a cached scene that did', () => {
    const { root, meshes } = avatar()
    setAvatarShadows(root, true)
    setAvatarShadows(root, false)
    expect(flags(meshes)).toEqual([[true, false], [true, false]])
  })

  it('casts and shades itself where self-shadows are on', () => {
    const { root, meshes } = avatar()
    setAvatarShadows(root, true)
    expect(flags(meshes)).toEqual([[true, true], [true, true]])
  })
})
