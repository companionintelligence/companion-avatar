import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { bindAnimationClipToModel } from './animationTrackBinding'

describe('bindAnimationClipToModel', () => {
  it('keeps target bind positions and scales while retaining bone rotations', () => {
    const root = new THREE.Group()
    const hips = new THREE.Bone()
    hips.name = 'Hips'
    root.add(hips)

    const source = new THREE.AnimationClip('source-walk', 1, [
      new THREE.VectorKeyframeTrack('mixamorig:Hips.position', [0, 1], [0, 0, 0, 0, 0.2, 0]),
      new THREE.QuaternionKeyframeTrack('mixamorig:Hips.quaternion', [0, 1], [0, 0, 0, 1, 0.2, 0, 0, 0.98]),
      new THREE.VectorKeyframeTrack('mixamorig:Hips.scale', [0, 1], [1, 1, 1, 1.1, 1.1, 1.1])
    ])

    const bound = bindAnimationClipToModel(source, root, 'walking')

    expect(bound.tracks.map((track) => track.name)).toEqual(['Hips.quaternion'])
    expect(source.tracks).toHaveLength(3)
    expect(bound).not.toBe(source)
  })

  it('transfers source rotation deltas onto the target bone rest rotation', () => {
    const sourceRoot = new THREE.Group()
    const sourceHips = new THREE.Bone()
    sourceHips.name = 'Hips'
    sourceHips.rotation.y = Math.PI / 4
    sourceRoot.add(sourceHips)

    const targetRoot = new THREE.Group()
    const targetHips = new THREE.Bone()
    targetHips.name = 'Hips'
    targetHips.rotation.y = Math.PI / 2
    targetRoot.add(targetHips)

    const sourceRest = sourceHips.quaternion.clone()
    const motion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.35)
    const sourceMotion = sourceRest.clone().multiply(motion)
    const source = new THREE.AnimationClip('source-walk', 1, [
      new THREE.QuaternionKeyframeTrack('Hips.quaternion', [0, 1], [
        sourceRest.x, sourceRest.y, sourceRest.z, sourceRest.w,
        sourceMotion.x, sourceMotion.y, sourceMotion.z, sourceMotion.w
      ])
    ])

    const bound = bindAnimationClipToModel(source, targetRoot, 'walking', { sourceRoot })
    const values = bound.tracks[0].values
    const firstKey = new THREE.Quaternion(values[0], values[1], values[2], values[3])
    const secondKey = new THREE.Quaternion(values[4], values[5], values[6], values[7])
    const expectedSecond = targetHips.quaternion.clone().multiply(motion).normalize()

    expect(Math.abs(firstKey.dot(targetHips.quaternion))).toBeGreaterThan(0.999999)
    expect(Math.abs(secondKey.dot(expectedSecond))).toBeGreaterThan(0.999999)
  })
})
