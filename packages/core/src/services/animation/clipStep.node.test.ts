import * as THREE from 'three'
import { expect, it } from 'vitest'

import {
  initializeAnimationState,
  initializeDefaultAnimation,
  setupAnimationState,
  startPerformance,
  updateAnimation
} from './animationService'
import { clipStep } from './clipStep'
import { GLB_CLIPS } from './config/animationClips'

const { Waving, 'idle-stable': IDLE } = GLB_CLIPS

// Played with three's own mixer. In both clips the one joint is turned. Only in the pose the avatar was modelled in it is not.
it.each([
  ['before the first frame of its greeting', 0],
  ['in the middle of it', 0.5],
  ['just before the end of it', 0.98]
])('has an avatar greet on when the page went into the background %s', (_when, seconds) => {
  const [avatar, arm] = [new THREE.Object3D(), new THREE.Object3D()]
  arm.name = 'arm'
  avatar.add(arm)
  const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -1).toArray()
  const track = new THREE.QuaternionKeyframeTrack('arm.quaternion', [0, 1], [...turned, ...turned])
  const mixer = new THREE.AnimationMixer(avatar)
  const actions = Object.fromEntries(
    [IDLE, Waving].map(({ name }) => [name, mixer.clipAction(new THREE.AnimationClip(name, 1, [track]))])
  )
  const state = initializeAnimationState()
  setupAnimationState(state, actions, mixer, avatar, GLB_CLIPS)
  initializeDefaultAnimation(state, state.currentPersonality, IDLE)

  /** A frame that comes that long after the last one. */
  const frame = (delta: number) => {
    mixer.update(clipStep(delta))
    updateAnimation(state, clipStep(delta))
    expect(arm.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.9)
  }
  const watch = (time: number) => {
    for (let passed = 0; passed < time; passed += 0.02) frame(0.02)
  }

  watch(0.2)
  startPerformance(state, { clip: { ...Waving, speed: 1 }, immediate: true, loopCount: 1, blendTime: 300 }, 0)
  startPerformance(state, { clip: IDLE, loopCount: Infinity, blendTime: 2000 }, 0)
  watch(seconds)
  expect(state.currentClip?.name).toBe('Waving')
  frame(15)
  watch(3)
  expect(state.currentClip?.name).toBe(IDLE.name)
})

it('keeps clips at their speed where frames are slow, as they are without a graphics card', () => {
  expect(clipStep(0.6)).toBe(0.6)
})
