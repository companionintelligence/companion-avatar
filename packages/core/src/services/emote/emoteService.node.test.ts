import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { Bone, Euler, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three'

import { defaultEmoteConfig } from './configs/emoteConfig'
import { moodConfigurations } from './configs/moodConfigurations'
import {
  applyEmotion,
  emoteUpdate,
  handleBargeIn,
  initializeEmoteState,
  resetEmoteState,
  setupEmoteStateForMorphTargets,
  setupEmoteStateForVRM,
  startPerformance
} from './emoteService'
import type { EmotionType, EmoteState } from './emoteTypes'
import { updateGaze } from './modules/gazeService'

const ALL_EMOTIONS: EmotionType[] = [
  'neutral',
  'happy',
  'angry',
  'sad',
  'fear',
  'disgust',
  'love',
  'sleep',
  'alert'
]

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('initializeEmoteState', () => {
  it('starts neutral, not performing, with sub-states initialized', () => {
    const s = initializeEmoteState()
    expect(s.currentEmotion).toBe('neutral')
    expect(s.isPerforming).toBe(false)
    expect(s.performanceStartTime).toBe(0)
    expect(s.blinkState.isBlinking).toBe(false)
    expect(s.blinkState.nextBlinkTime).toBeGreaterThan(0)
  })
})

/** Long enough for all of a look to have come on. */
const settle = (s: EmoteState) => emoteUpdate(s, 2, defaultEmoteConfig)

describe('applyEmotion — baseline target math', () => {
  it('writes the mood baseline onto state.targets', () => {
    const s = initializeEmoteState()
    const res = applyEmotion(s, 'happy')
    settle(s)

    expect(res.success).toBe(true)
    // happy baseline: mouthSmile 0.6, eyesLookDown 0.1.
    expect(s.targets.mouthSmile).toBeCloseTo(0.6)
    expect(s.targets.eyesLookDown).toBeCloseTo(0.1)
    expect(s.currentEmotion).toBe('happy')
  })

  it('applies the angry baseline including hand-fist targets', () => {
    const s = initializeEmoteState()
    applyEmotion(s, 'angry')
    settle(s)
    expect(s.targets.browDownLeft).toBeCloseTo(0.6)
    expect(s.targets.handFistLeft).toBeCloseTo(1)
    expect(s.currentEmotion).toBe('angry')
  })

  it('clears sparse baseline keys when the emotion changes', () => {
    const s = initializeEmoteState()
    applyEmotion(s, 'angry')
    settle(s)
    applyEmotion(s, 'happy')
    settle(s)
    settle(s)

    expect(s.targets.browDownLeft ?? 0).toBe(0)
    expect(s.targets.mouthFrownLeft ?? 0).toBe(0)
    expect(s.targets.mouthSmile).toBeCloseTo(0.6)
  })

  it('applies the alert baseline with fear-like wide eyes and inner brow', () => {
    const s = initializeEmoteState()
    const res = applyEmotion(s, 'alert')
    settle(s)

    expect(res.success).toBe(true)
    expect(s.currentEmotion).toBe('alert')
    // alert reuses fear's wide-eye and inner-brow targets.
    expect(s.targets.browInnerUp).toBeCloseTo(0.7)
    expect(s.targets.eyeWideLeft).toBeCloseTo(0.6)
    expect(s.targets.eyeWideRight).toBeCloseTo(0.6)
  })

  it('still reports an unknown mood as a failure with a warning', () => {
    const s = initializeEmoteState()
    const before = { ...s.targets }
    const res = applyEmotion(s, 'made-up' as EmotionType)
    // No mood config for this name → fail and warn; nothing is applied.
    expect(res.success).toBe(false)
    expect(console.warn).toHaveBeenCalled()
    expect(s.currentEmotion).toBe('neutral')
    expect(s.targets).toEqual(before)
  })

  it('ignores empty/undefined emotion input', () => {
    const s = initializeEmoteState()
    expect(applyEmotion(s, '' as EmotionType).success).toBe(true)
    expect(s.currentEmotion).toBe('neutral')
  })
})

describe('moodConfigurations completeness', () => {
  it('defines a baseline for every emotion', () => {
    for (const emotion of ALL_EMOTIONS) {
      expect(moodConfigurations[emotion]).toBeDefined()
      expect(moodConfigurations[emotion].baseline).toBeDefined()
      expect(Object.keys(moodConfigurations[emotion].baseline).length).toBeGreaterThan(0)
    }
  })

  it('keeps all baseline expression values within the valid 0..1 range', () => {
    for (const key of Object.keys(moodConfigurations)) {
      const baseline = moodConfigurations[key].baseline
      for (const [name, value] of Object.entries(baseline)) {
        expect(value, `${key}.${name}`).toBeGreaterThanOrEqual(0)
        expect(value, `${key}.${name}`).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('startPerformance', () => {
  it('marks the state performing and schedules a relaxation window', () => {
    const s = initializeEmoteState()
    const res = startPerformance(s, { emotion: 'happy' })

    expect(res.success).toBe(true)
    expect(s.isPerforming).toBe(true)
    expect(s.performanceStartTime).toBeGreaterThan(0)
    // Relaxation is at least the 2s animation floor after the start time.
    expect(s.relaxationTime).toBeGreaterThanOrEqual(s.performanceStartTime + 2000)
    expect(s.currentEmotion).toBe('happy')
  })

  it('honors a longer explicit relaxTime over the 2s floor', () => {
    const s = initializeEmoteState()
    startPerformance(s, { emotion: 'sad', relaxTime: 5000 })
    expect(s.relaxationTime).toBeGreaterThanOrEqual(s.performanceStartTime + 5000)
  })

  it('keeps a look that is held, then lets it fade', () => {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const s = initializeEmoteState()
    startPerformance(s, { emotion: 'happy', holdTime: 5000 })
    const smile = () => {
      settle(s)
      return s.targets.mouthSmile ?? 0
    }
    const full = moodConfigurations.happy.baseline.mouthSmile!
    now = 5900
    expect(smile()).toBeCloseTo(full, 5)
    now = 7000
    expect(smile()).toBeLessThan(full)
    now = 8001
    expect(smile()).toBeLessThan(0.01)
    expect(s.currentEmotion).toBe('neutral')
  })

  it('is a safe no-op when no performance data is supplied', () => {
    const s = initializeEmoteState()
    const res = startPerformance(s, undefined as never)
    expect(res.success).toBe(true)
    expect(s.isPerforming).toBe(false)
  })
})

describe('handleBargeIn', () => {
  it('relaxes a performing state back to neutral', () => {
    const s = initializeEmoteState()
    startPerformance(s, { emotion: 'angry' })
    expect(s.isPerforming).toBe(true)

    handleBargeIn(s)

    expect(s.isPerforming).toBe(false)
    expect(s.currentEmotion).toBe('neutral')
    expect(s.performanceStartTime).toBe(0)
    expect(s.relaxationTime).toBe(0)
  })

  it('lets an interrupted look fade instead of leaving it frozen', () => {
    const s = initializeEmoteState()
    startPerformance(s, { emotion: 'angry' })
    settle(s)
    expect(s.targets.browDownLeft).toBeGreaterThan(0.5)

    handleBargeIn(s)
    settle(s)
    settle(s)

    expect(s.targets.browDownLeft ?? 0).toBe(0)
    expect(s.targets.mouthFrownLeft ?? 0).toBe(0)
  })
})

describe('emoteUpdate', () => {
  it('runs a full tick without throwing and clears the performing flag once relaxed', () => {
    const s = initializeEmoteState()
    // Force an already-elapsed relaxation window so the performing branch resets.
    s.isPerforming = true
    s.relaxationTime = performance.now() - 1

    expect(() => emoteUpdate(s, 0.016, defaultEmoteConfig)).not.toThrow()
    expect(s.isPerforming).toBe(false)
  })

  it('is safe to call on a fresh (non-performing) state', () => {
    const s = initializeEmoteState()
    expect(() => emoteUpdate(s, 0.016, defaultEmoteConfig)).not.toThrow()
  })
})

describe('avatar switch VRM → GLB (regression: emote state leak)', () => {
  const makeVrm = () => ({ lookAt: undefined }) as never

  it('setupEmoteStateForMorphTargets clears the stale VRM binding', () => {
    const s = initializeEmoteState()
    setupEmoteStateForVRM(s, makeVrm())
    expect(s.vrm).toBeDefined()

    const morphs = [{ morphTargetInfluences: [0, 0] }]
    setupEmoteStateForMorphTargets(s, morphs, { mouthSmile: [1] })

    expect(s.vrm).toBeUndefined() // the leak fix — the gaze no longer drives the old VRM
    expect(s.morphs).toBe(morphs)
  })

  it('lets go of the last avatar for one whose face cannot move, too', () => {
    const s = initializeEmoteState()
    for (const morphs of [[], [{ morphTargetInfluences: [0] }]]) {
      setupEmoteStateForVRM(s, makeVrm())
      expect(setupEmoteStateForMorphTargets(s, morphs, {}).success).toBe(true)
      expect(s.vrm).toBeUndefined()
    }
  })

  it('setupEmoteStateForVRM clears stale GLB morph bindings', () => {
    const s = initializeEmoteState()
    setupEmoteStateForMorphTargets(s, [{ morphTargetInfluences: [0] }], { mouthSmile: [0] })
    expect(s.morphs).toBeDefined()

    setupEmoteStateForVRM(s, makeVrm())

    expect(s.morphs).toBeUndefined()
    expect(s.dictionary).toBeUndefined()
    expect(s.vrm).toBeDefined()
  })
})

describe('neck rest orientation across reset and rig changes (M26)', () => {
  it('keeps the captured neck rest quaternion across reset', () => {
    const s = initializeEmoteState()
    s.gazeState.neckOptions.quaternions.default = [0, 0, 0, 1]

    resetEmoteState(s)

    expect(s.gazeState.neckOptions.quaternions.default).toEqual([0, 0, 0, 1])
  })

  it('returns a turned neck to its rest orientation after reset while the player is hidden', () => {
    const s = initializeEmoteState()
    const neck = new Bone()
    neck.quaternion.set(0, Math.SQRT1_2, 0, Math.SQRT1_2) // turned 90 degrees about Y
    s.bones = { neck }
    s.camera = { position: new Vector3(0, 1.5, 2) } as never
    s.gazeState.neckOptions.quaternions.default = [0, 0, 0, 1]

    resetEmoteState(s)
    for (let i = 0; i < 6; i++) updateGaze(s, 1, defaultEmoteConfig)

    expect(neck.quaternion.angleTo(new Quaternion(0, 0, 0, 1))).toBeLessThan(0.001)
  })

  it('clears the neck rest orientation when the avatar rig changes', () => {
    const s = initializeEmoteState()
    s.gazeState.neckOptions.quaternions.default = [0, 0, 0, 1]

    setupEmoteStateForMorphTargets(s, [{ morphTargetInfluences: [0] }], { mouthSmile: [0] })

    expect(s.gazeState.neckOptions.quaternions.default).toBeNull()
  })

  it('keeps the neck rest orientation when the same meshes are bound again in a new array', () => {
    const s = initializeEmoteState()
    const mesh = { morphTargetInfluences: [0] }
    setupEmoteStateForMorphTargets(s, [mesh], { mouthSmile: [0] })
    s.gazeState.neckOptions.quaternions.default = [0, 0, 0, 1]

    // The avatar effect rebuilds its morph array on every run, but the meshes are the same.
    setupEmoteStateForMorphTargets(s, [mesh], { mouthSmile: [0] })

    expect(s.gazeState.neckOptions.quaternions.default).toEqual([0, 0, 0, 1])
  })
})

describe('neck rest across an avatar switch', () => {
  // The player stands to the side (peripheral vision) or below the hips (hidden).
  const at = (x: number, y: number, z: number) => {
    const camera = new PerspectiveCamera()
    camera.position.set(x, y, z)
    return camera
  }
  const SIDE = at(2.5, 1.6, -1)
  const HIDDEN = at(0, -1, -2)

  // A head and neck under one node. The neck's raw pitch is its rest orientation.
  const avatar = (neckPitch: number) => {
    const node = new Object3D()
    const neck = new Bone()
    neck.quaternion.setFromEuler(new Euler(neckPitch, 0, 0))
    const head = new Bone()
    head.position.set(0, 1.7, 0)
    node.add(neck, head)
    node.updateMatrixWorld(true)
    return { node, neck, head }
  }

  const bind = (s: EmoteState, a: ReturnType<typeof avatar>) => {
    s.node = a.node
    s.bones = { neck: a.neck, Head: a.head }
  }

  // The new neck captures its rest on a frame with the player to the side, is then turned away,
  // and returns to its rest once the player is hidden. Its rest is identity, not the old pitch.
  const captureRestThenHide = (s: EmoteState, neck: Bone) => {
    s.camera = SIDE
    updateGaze(s, 1 / 60, defaultEmoteConfig)
    neck.quaternion.setFromEuler(new Euler(0, 0.6, 0))
    s.camera = HIDDEN
    for (let i = 0; i < 300; i++) updateGaze(s, 1 / 60, defaultEmoteConfig)
  }

  it('returns a GLB avatar with a different mesh count to its own neck rest, not the previous one', () => {
    const s = initializeEmoteState()
    const a = avatar(0.4)
    setupEmoteStateForMorphTargets(s, [{ morphTargetInfluences: [0] }, { morphTargetInfluences: [0] }], {
      mouthSmile: [0]
    })
    bind(s, a)
    s.camera = SIDE
    updateGaze(s, 1 / 60, defaultEmoteConfig)
    expect(s.gazeState.neckOptions.quaternions.default).not.toBeNull()

    const b = avatar(0)
    setupEmoteStateForMorphTargets(s, [{ morphTargetInfluences: [0] }], { mouthSmile: [0] })
    expect(s.gazeState.neckOptions.quaternions.default).toBeNull()
    bind(s, b)
    captureRestThenHide(s, b.neck)

    expect(b.neck.quaternion.angleTo(new Quaternion())).toBeLessThan(1e-3)
  })

  it('returns a VRM avatar to its own neck rest, not the one before it', () => {
    const vrmOf = (node: Object3D) => ({ scene: node, lookAt: { lookAt: vi.fn() } }) as never
    const s = initializeEmoteState()
    const a = avatar(0.4)
    setupEmoteStateForVRM(s, vrmOf(a.node))
    bind(s, a)
    s.camera = SIDE
    updateGaze(s, 1 / 60, defaultEmoteConfig)
    expect(s.gazeState.neckOptions.quaternions.default).not.toBeNull()

    const b = avatar(0)
    setupEmoteStateForVRM(s, vrmOf(b.node))
    expect(s.gazeState.neckOptions.quaternions.default).toBeNull()
    bind(s, b)
    captureRestThenHide(s, b.neck)

    expect(b.neck.quaternion.angleTo(new Quaternion())).toBeLessThan(1e-3)
  })
})
