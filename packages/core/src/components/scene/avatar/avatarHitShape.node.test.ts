import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import { setAvatarHitShape } from './avatarHitShape'

/** A standing avatar in outline, its arms held out to the sides, with a mesh that must not be tested by triangles. */
const standing = () => {
  const avatar = new THREE.Group()
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1))
  mesh.position.y = 1
  const joint = (x: number, y: number) => {
    const bone = new THREE.Bone()
    bone.position.set(x, y, 0)
    avatar.add(bone)
    return bone
  }
  const joints = {
    hips: joint(0, 1), neck: joint(0, 1.45), head: joint(0, 1.55),
    leftArm: joint(0.18, 1.4), leftForeArm: joint(0.45, 1.4), leftHand: joint(0.7, 1.4),
    rightArm: joint(-0.18, 1.4), rightForeArm: joint(-0.45, 1.4), rightHand: joint(-0.7, 1.4)
  }
  avatar.add(mesh)
  avatar.updateMatrixWorld(true)
  return { avatar, mesh, joints }
}

/** What a ray hits that comes from 2 m in front of the avatar and goes straight back. */
const hitsAt = (avatar: THREE.Object3D, x: number, y: number) =>
  new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1)).intersectObject(avatar, true)

describe('the shape that pointers hit', () => {
  it.each([
    ['face', 0, 1.62, 1.88],
    ['chest', 0, 1.3, 1.85],
    ['shin', 0.1, 0.3, 1.86],
    ['hand', 0.7, 1.4, 1.93]
  ])('takes a ray at the %s, where it enters the body, without testing a triangle', (_part, x, y, distance) => {
    const { avatar, mesh, joints } = standing()
    const triangles = vi.spyOn(mesh, 'raycast')
    setAvatarHitShape(avatar, joints)
    const hits = hitsAt(avatar, x, y)
    expect(hits).toHaveLength(1)
    expect(hits[0].object).toBe(avatar)
    expect(hits[0].distance).toBeCloseTo(distance, 1)
    expect(hits[0].point.z).toBeCloseTo(2 - hits[0].distance, 6)
    expect(triangles).not.toHaveBeenCalled()
  })

  it.each([['beside the face', 0.25, 1.65], ['above the head', 0, 1.85], ['under an arm', 0.4, 1.1]])('lets a ray %s pass', (_where, x, y) => {
    const { avatar, joints } = standing()
    setAvatarHitShape(avatar, joints)
    expect(hitsAt(avatar, x, y)).toEqual([])
  })

  it('follows the bones, and the size of the world around the avatar', () => {
    const { avatar, joints } = standing()
    setAvatarHitShape(avatar, joints)
    joints.leftHand.position.y = 1.9
    avatar.scale.setScalar(0.5)
    avatar.updateMatrixWorld(true)
    expect(hitsAt(avatar, 0.35, 0.95)).toHaveLength(1)
    expect(hitsAt(avatar, 0.35, 0.7)).toEqual([])
    expect(hitsAt(avatar, 0, 0.78)).toHaveLength(1)
    expect(hitsAt(avatar, 0, 1.62)).toEqual([])
  })

  it('takes the touch of a hand in XR, and keeps XR pointers from testing the meshes', () => {
    const { avatar, joints } = standing()
    setAvatarHitShape(avatar, joints)
    const touch = (z: number) => {
      const intersects: THREE.Intersection[] = []
      const { spherecast } = avatar as unknown as { spherecast: (sphere: THREE.Sphere, intersects: THREE.Intersection[]) => void }
      spherecast(new THREE.Sphere(new THREE.Vector3(0, 1.3, z), 0.1), intersects)
      return intersects
    }
    expect(touch(0.3)).toEqual([])
    expect(touch(0.2)).toHaveLength(1)
    expect(touch(0.2)[0].distance).toBeCloseTo(0.05, 6)
    expect(touch(0.2)[0].point.z).toBeCloseTo(0.15, 6)
    expect(avatar).toHaveProperty('intersectChildren', false)
  })

  it('leaves an avatar whose bones are not known as it is', () => {
    const { avatar, mesh, joints } = standing()
    setAvatarHitShape(avatar, { ...joints, head: undefined })
    expect(hitsAt(avatar, 0, 1.3)[0].object).toBe(mesh)
  })
})
