import { types } from 'node:util'
import { VRMSpringBoneJoint, VRMSpringBoneManager } from '@pixiv/three-vrm'
import { Matrix4, Object3D } from 'three'
import { describe, expect, it } from 'vitest'

import { InverseOf, watchSpringCentresWithoutProxy } from './springCentre'

/** Two locks of hair on a body that walks and turns, as many frames long as asked. Returns how each bone hangs in each frame. */
const swing = (frames: number) => {
  const body = new Object3D()
  const manager = new VRMSpringBoneManager()
  const bones: Object3D[] = []
  for (const side of [-1, 1]) {
    let parent = body
    for (let i = 0; i < 4; i++) {
      const bone = new Object3D()
      bone.position.set(i ? 0.01 : 0.1 * side, i ? -0.08 : 1.6, 0.02)
      parent.add(bone)
      bones.push(bone)
      parent = bone
    }
  }
  body.updateMatrixWorld(true)
  bones.forEach((bone, i) => {
    if (i % 4 === 3) return
    const joint = new VRMSpringBoneJoint(bone, bones[i + 1], { stiffness: 0.7, gravityPower: 0.2, dragForce: 0.3 })
    joint.center = body
    manager.addJoint(joint)
  })
  manager.setInitState()

  const poses: number[][] = []
  for (let frame = 0; frame < frames; frame++) {
    // The body stands still for a while in the middle, so a frame without any change is in it too
    const time = Math.min(frame, 40) / 60 + Math.max(0, frame - 80) / 60
    body.position.set(Math.sin(time * 3), 0, time)
    body.rotation.y = Math.sin(time * 5)
    body.updateMatrixWorld()
    manager.update(1 / 60)
    poses.push(bones.flatMap((bone) => bone.quaternion.toArray()))
  }
  return { body, poses }
}

describe('watchSpringCentresWithoutProxy', () => {
  it('leaves the matrix of the centre a plain array, and every spring swings exactly as before', () => {
    const before = swing(160)
    // three-vrm still needs this. The day it does not, springCentre.ts can go.
    expect(types.isProxy(before.body.matrixWorld.elements)).toBe(true)

    watchSpringCentresWithoutProxy()
    const after = swing(160)
    expect(types.isProxy(after.body.matrixWorld.elements)).toBe(false)
    expect(after.poses).toEqual(before.poses)
    // The springs did swing
    expect(new Set(before.poses.map((pose) => pose[0])).size).toBeGreaterThan(100)
  })
})

describe('InverseOf', () => {
  it('follows the matrix it was made for', () => {
    const matrix = new Matrix4()
    const watcher = new InverseOf(matrix)
    expect(watcher.inverse.toArray()).toEqual(new Matrix4().toArray())
    matrix.makeTranslation(1, 2, 3)
    expect(watcher.inverse.toArray()).toEqual(new Matrix4().makeTranslation(1, 2, 3).invert().toArray())
  })
})
