import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  clearAnimationQueue,
  initializeAnimationState,
  initializeDefaultAnimation,
  setupAnimationState,
  startPerformance,
  updateAnimation
} from './animationService'
import type { AnimationClip } from './animationTypes'
import { GLB_CLIPS, VRMA_CLIPS } from './config/animationClips'

const FRAME_MS = 20
const IDLE = GLB_CLIPS['idle-stable']
const { Waving, Clapping, Talking, dance, Thinking } = GLB_CLIPS

// An avatar is shown as soon as it can stand, and its other clips arrive while it does. These play them with three's own
// mixer. In every clip here the one joint is turned. Only in the pose the avatar was modelled in it is not.
describe('a clip that is asked for before it has arrived', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  /** An avatar that stands there and has no other clip yet. */
  const standing = (catalog: Record<string, AnimationClip> = GLB_CLIPS) => {
    const [avatar, arm] = [new THREE.Object3D(), new THREE.Object3D()]
    arm.name = 'arm'
    avatar.add(arm)
    const mixer = new THREE.AnimationMixer(avatar)
    const actions: Record<string, THREE.AnimationAction> = {}
    const coming = new Set(Object.keys(catalog))
    const hurried: string[] = []
    const arrive = ({ name }: AnimationClip) => {
      const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -1).toArray()
      actions[name] = mixer.clipAction(
        new THREE.AnimationClip(name, 1, [new THREE.QuaternionKeyframeTrack('arm.quaternion', [0, 1], [...turned, ...turned])])
      )
      coming.delete(name)
    }
    const idle = catalog === GLB_CLIPS ? IDLE : VRMA_CLIPS.idle_loop
    arrive(idle)

    const state = initializeAnimationState()
    setupAnimationState(state, actions, mixer, avatar, catalog, {
      awaits: (name) => coming.has(name),
      hurry: (name) => hurried.push(name)
    })
    initializeDefaultAnimation(state, state.currentPersonality, idle)

    /** Draws frames for that long, and looks in each of them that the avatar is not in the pose it was modelled in. */
    const wait = (ms: number) => {
      for (let passed = 0; passed < ms; passed += FRAME_MS) {
        vi.advanceTimersByTime(FRAME_MS)
        mixer.update(FRAME_MS / 1000)
        updateAnimation(state, FRAME_MS / 1000)
        expect(arm.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.9)
      }
    }
    return {
      state,
      arrive,
      hurried,
      wait,
      fail: ({ name }: AnimationClip) => coming.delete(name),
      ask: (clip: AnimationClip, immediate = true) => startPerformance(state, { clip, immediate, blendTime: 200 }, 0),
      greet: () => startPerformance(state, { clip: Waving, immediate: true, givesWay: true, blendTime: 200 }, 0),
      playing: () => state.currentClip?.name
    }
  }

  it('is loaded first and plays when it is there, and the avatar stands until then', () => {
    const { ask, hurried, wait, arrive, playing } = standing()
    ask(Waving)
    expect(hurried).toEqual(['Waving'])
    wait(1000)
    expect(playing()).toBe(IDLE.name)
    arrive(Waving)
    wait(FRAME_MS)
    expect(playing()).toBe('Waving')
    wait(2000)
    expect(playing()).toBe(IDLE.name)
  })

  it('is left out when it takes longer than three seconds', () => {
    const { ask, wait, arrive, playing, state } = standing()
    ask(dance)
    wait(3100)
    arrive(dance)
    wait(500)
    expect(playing()).toBe(IDLE.name)
    expect(state.queue).toEqual([])
  })

  it('is left out when it fails to load', () => {
    const { ask, wait, fail, playing, state } = standing()
    ask(Waving)
    wait(100)
    fail(Waving)
    wait(FRAME_MS)
    expect(playing()).toBe(IDLE.name)
    expect(state.queue).toEqual([])
  })

  it('gives way to one that is asked for after it', () => {
    const { ask, wait, arrive, playing } = standing()
    arrive(Clapping)
    ask(Waving)
    ask(Clapping)
    expect(playing()).toBe('Clapping')
    arrive(Waving)
    wait(500)
    expect(playing()).toBe('Clapping')
    wait(1500)
    expect(playing()).toBe(IDLE.name)
  })

  it('interrupts a greeting that has come late itself, and does not stop it if it never comes', () => {
    const { ask, greet, wait, arrive, playing } = standing()
    ask(dance)
    arrive(Waving)
    greet()
    wait(100)
    expect(playing()).toBe('Waving')
    arrive(dance)
    wait(FRAME_MS)
    expect(playing()).toBe('dance')

    const other = standing()
    other.ask(dance)
    other.arrive(Waving)
    other.greet()
    other.fail(dance)
    other.wait(500)
    expect(other.playing()).toBe('Waving')
  })

  it('interrupts the gesture that plays when it arrives, as it would have when it was asked for', () => {
    const { ask, wait, arrive, playing } = standing()
    arrive(Clapping)
    ask(Clapping)
    ask(Waving)
    wait(100)
    expect(playing()).toBe('Clapping')
    arrive(Waving)
    wait(FRAME_MS)
    expect(playing()).toBe('Waving')
  })

  it('lets the gesture that plays finish when it never comes', () => {
    const { ask, wait, arrive, fail, playing } = standing()
    arrive(Clapping)
    ask(Clapping)
    ask(Waving)
    ask(IDLE, false)
    wait(300)
    fail(Waving)
    wait(300)
    expect(playing()).toBe('Clapping')
    wait(1000)
    expect(playing()).toBe(IDLE.name)
  })

  it('has the avatar stand after a gesture while the next one in line is still on its way', () => {
    const { ask, wait, arrive, playing } = standing()
    arrive(Clapping)
    ask(Clapping)
    ask(Talking, false)
    wait(2000)
    expect(playing()).toBe(IDLE.name)
    arrive(Talking)
    wait(500)
    expect(playing()).toBe('Talking')
  })

  it('does not hold up what is behind it in line when it never comes', () => {
    const { ask, wait, arrive, playing } = standing()
    arrive(Clapping)
    // Another avatar's clip: a cue may name any
    ask(VRMA_CLIPS.pose as AnimationClip, false)
    ask(Clapping, false)
    wait(FRAME_MS)
    expect(playing()).toBe('Clapping')
  })

  it('is forgotten with the line it waits in', () => {
    const { ask, wait, arrive, playing, state } = standing()
    ask(Waving)
    clearAnimationQueue(state)
    arrive(Waving)
    wait(500)
    expect(playing()).toBe(IDLE.name)
  })

  it('is chosen for its kind before a loaded clip of another kind, but after a loaded one of the same', () => {
    const early = standing()
    early.arrive(Clapping)
    startPerformance(early.state, { category: 'expression', immediate: true }, 0)
    expect(early.hurried).toEqual(['Surprised'])
    expect(early.playing()).toBe(IDLE.name)

    const later = standing()
    later.arrive(Thinking)
    startPerformance(later.state, { category: 'expression', immediate: true }, 0)
    expect(later.hurried).toEqual([])
    expect(later.playing()).toBe('Thinking')
  })

  it('is chosen before standing where an avatar has no clip of the kind at all', () => {
    const { state, hurried, playing } = standing(VRMA_CLIPS as Record<string, AnimationClip>)
    startPerformance(state, { category: 'expression', immediate: true }, 0)
    expect(hurried).toEqual(['surprise_greet'])
    expect(playing()).toBe('idle_loop')
  })

  it('is not what idle variety changes to', () => {
    const { state, wait, playing, hurried } = standing()
    state.cyclingState.cyclingEnabled = true
    state.cyclingState.cycleInterval = 100
    wait(3000)
    expect(playing()).toBe(IDLE.name)
    expect(hurried).toEqual([])
  })
})
