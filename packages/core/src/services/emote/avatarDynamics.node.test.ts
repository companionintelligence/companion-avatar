import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AvatarDynamicsEngine } from './avatarDynamics'

describe('AvatarDynamicsEngine render-layer behavior', () => {
  it('maps pointer tracking into gaze blendshapes and bounded neck motion', () => {
    const engine = new AvatarDynamicsEngine()
    const output = engine.update({
      elapsedTime: 0,
      delta: 1 / 60,
      pointerX: 1,
      pointerY: 1
    })

    expect(output.blendshapes.eyeLookInRight).toBeGreaterThan(0)
    expect(output.blendshapes.eyeLookOutLeft).toBeGreaterThan(0)
    expect(output.blendshapes.eyeLookUpLeft).toBeGreaterThan(0)
    expect(output.blendshapes.eyeLookUpRight).toBeGreaterThan(0)
    expect(Math.abs(output.boneRotations.Head.y)).toBeLessThanOrEqual(0.45)
    expect(Math.abs(output.boneRotations.Head.x)).toBeLessThanOrEqual(0.25)
  })

  it('couples vocal energy to brows, cheeks, and full-body rest posture', () => {
    const engine = new AvatarDynamicsEngine()
    const output = engine.update({
      elapsedTime: 1,
      delta: 1 / 60,
      audioState: {
        energy: 0.9,
        lowBand: 0.7,
        midBand: 0.8,
        highBand: 0.6,
        isSpeaking: true
      },
      conversationState: 'speaking'
    })

    expect(output.blendshapes.browInnerUp).toBeGreaterThan(0)
    expect(output.blendshapes.cheekSquintLeft).toBeGreaterThan(0)
    expect(output.boneRotations.LeftShoulder).toBeDefined()
    expect(output.boneRotations.Spine2).toBeDefined()
    // The arms are the clip's (see idlePose.node.test.ts)
    expect(output.boneRotations.LeftArm).toBeUndefined()
    expect(output.boneRotations.LeftForeArm).toBeUndefined()
  })

  it('adds attentive listening and thinking behavior without leaving stale face state', () => {
    const engine = new AvatarDynamicsEngine()
    const listening = engine.update({
      elapsedTime: 1,
      delta: 1 / 60,
      conversationState: 'listening'
    })
    const thinking = engine.update({
      elapsedTime: 1.1,
      delta: 1 / 60,
      conversationState: 'thinking'
    })

    expect(listening.blendshapes.browInnerUp).toBeGreaterThan(0)
    expect(thinking.blendshapes.eyeLookInRight).toBeGreaterThan(0)
    expect(thinking.boneRotations.Head.y).toBeGreaterThan(0)

    engine.reset()
    const idle = engine.update({ elapsedTime: 1.2, delta: 1 / 60 })
    expect(idle.blendshapes.browInnerUp).toBe(0)
    expect(idle.boneRotations.Head.y).toBeCloseTo(0, 4)
  })

  it('forces a semantic blink after speech ends', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const engine = new AvatarDynamicsEngine()
    engine.update({ elapsedTime: 1, delta: 1 / 60, conversationState: 'speaking' })
    engine.update({ elapsedTime: 2.08, delta: 1 / 60, conversationState: 'idle' })
    const afterSpeech = engine.update({ elapsedTime: 2.12, delta: 1 / 60, conversationState: 'idle' })

    expect(afterSpeech.blendshapes.eyeBlinkLeft).toBeGreaterThan(0)
    expect(afterSpeech.blendshapes.eyeBlinkRight).toBeGreaterThan(0)
    vi.restoreAllMocks()
  })
})

describe('AvatarDynamicsEngine speech head motion', () => {
  const AMP = 2 * (Math.PI / 180)
  // Expected sway for a time counted from speech start: 0.3 times the amplitude, on a 5 s sine.
  const swayAt = (tSinceStartMs: number, amplitudeRad = AMP) =>
    0.3 * amplitudeRad * Math.sin((2 * Math.PI * tSinceStartMs) / 5000)

  it('adds a sway offset to the head while speaking', () => {
    const engine = new AvatarDynamicsEngine()
    engine.update({ elapsedTime: 1, delta: 1 / 60, conversationState: 'speaking' })
    const output = engine.update({ elapsedTime: 2.5, delta: 1 / 60, conversationState: 'speaking' })

    expect(output.boneRotations.Head.y).toBeCloseTo(swayAt(1500), 6)
    expect(output.boneRotations.Head.y).not.toBe(0)
    // No phrase ends reach the engine yet, so there is no nod on the pitch channel.
    expect(output.boneRotations.Head.x).toBeCloseTo(0, 6)
  })

  it('leaves the head still while idle', () => {
    const engine = new AvatarDynamicsEngine()
    for (const elapsedTime of [1, 2.5, 6]) {
      const output = engine.update({ elapsedTime, delta: 1 / 60 })
      expect(output.boneRotations.Head.x).toBeCloseTo(0, 6)
      expect(output.boneRotations.Head.y).toBeCloseTo(0, 6)
    }
  })

  it('adds no speech offset when nods are disabled', () => {
    const engine = new AvatarDynamicsEngine({ speech: { nods: { enabled: false } } })
    engine.update({ elapsedTime: 1, delta: 1 / 60, conversationState: 'speaking' })
    const output = engine.update({ elapsedTime: 2.5, delta: 1 / 60, conversationState: 'speaking' })

    expect(output.boneRotations.Head.x).toBeCloseTo(0, 6)
    expect(output.boneRotations.Head.y).toBeCloseTo(0, 6)
  })

  it('uses the configured amplitude', () => {
    const engine = new AvatarDynamicsEngine({ speech: { nods: { amplitudeDeg: 4 } } })
    engine.update({ elapsedTime: 1, delta: 1 / 60, conversationState: 'speaking' })
    const output = engine.update({ elapsedTime: 2.5, delta: 1 / 60, conversationState: 'speaking' })

    expect(output.boneRotations.Head.y).toBeCloseTo(swayAt(1500, 2 * AMP), 6)
  })

  it('keeps the eyes where they were while the head nods, turns and tilts', () => {
    const held = (head?: { x: number; y: number; z: number }) => {
      const engine = new AvatarDynamicsEngine()
      const { boneRotations, blendshapes } = engine.update({ elapsedTime: 0, delta: 1 / 60, head })
      const { eyeLookOutLeft, eyeLookOutRight, eyeLookUpLeft, eyeLookDownLeft } = blendshapes
      return {
        head: boneRotations.Head,
        left: eyeLookOutLeft - eyeLookOutRight,
        up: eyeLookUpLeft - eyeLookDownLeft
      }
    }
    const before = held()
    const after = held({ x: 0.09, y: 0.09, z: 0.05 })

    expect(after.head.x - before.head.x).toBeCloseTo(0.09)
    expect(after.head.y - before.head.y).toBeCloseTo(0.09)
    expect(after.head.z - before.head.z).toBeCloseTo(0.05)
    // Down and to the left goes the head, so up and to the right go the eyes.
    expect(after.up).toBeGreaterThan(before.up + 0.1)
    expect(after.left).toBeLessThan(before.left - 0.1)
  })

  it('eases the head offset out once the silence has held', () => {
    const engine = new AvatarDynamicsEngine()
    engine.update({ elapsedTime: 1, delta: 1 / 60, conversationState: 'speaking' })
    engine.update({ elapsedTime: 5.25, delta: 1 / 60, conversationState: 'idle' })
    // Silence began at 5.25 s. The sway holds through the first 400 ms of it.
    const holding = engine.update({ elapsedTime: 5.5, delta: 1 / 60, conversationState: 'idle' })
    // At 5.75 s the silence has lasted 500 ms, so the 250 ms ease-out starts there.
    engine.update({ elapsedTime: 5.75, delta: 1 / 60, conversationState: 'idle' })
    const halfway = engine.update({ elapsedTime: 5.875, delta: 1 / 60, conversationState: 'idle' })
    const done = engine.update({ elapsedTime: 6, delta: 1 / 60, conversationState: 'idle' })

    expect(holding.boneRotations.Head.y).toBeCloseTo(swayAt(4500), 6)
    expect(halfway.boneRotations.Head.y / swayAt(4875)).toBeCloseTo(0.5, 6)
    expect(done.boneRotations.Head.y).toBeCloseTo(0, 6)
  })

  it('keeps the sway through a short pause between words', () => {
    const engine = new AvatarDynamicsEngine()
    engine.update({ elapsedTime: 1, delta: 1 / 60, conversationState: 'speaking' })
    engine.update({ elapsedTime: 2, delta: 1 / 60, conversationState: 'idle' })
    const resumed = engine.update({ elapsedTime: 2.25, delta: 1 / 60, conversationState: 'speaking' })

    // The window was not restarted, so the sway is still on its original 5 s cycle.
    expect(resumed.boneRotations.Head.y).toBeCloseTo(swayAt(1250), 6)
  })

  it('starts a new speech window after a full stop', () => {
    const engine = new AvatarDynamicsEngine()
    engine.update({ elapsedTime: 1, delta: 1 / 60, conversationState: 'speaking' })
    engine.update({ elapsedTime: 2, delta: 1 / 60, conversationState: 'idle' })
    engine.update({ elapsedTime: 2.5, delta: 1 / 60, conversationState: 'idle' })
    engine.update({ elapsedTime: 3, delta: 1 / 60, conversationState: 'idle' })
    const restarted = engine.update({ elapsedTime: 4, delta: 1 / 60, conversationState: 'speaking' })
    const later = engine.update({ elapsedTime: 5.5, delta: 1 / 60, conversationState: 'speaking' })

    // The new window ramps in from zero at 4 s, then sways from its own start.
    expect(restarted.boneRotations.Head.y).toBeCloseTo(0, 6)
    expect(later.boneRotations.Head.y).toBeCloseTo(swayAt(1500), 6)
  })

  it('starts a fresh speech window after reset', () => {
    const engine = new AvatarDynamicsEngine()
    engine.update({ elapsedTime: 1, delta: 1 / 60, conversationState: 'speaking' })
    engine.update({ elapsedTime: 2.5, delta: 1 / 60, conversationState: 'speaking' })
    engine.reset()
    engine.update({ elapsedTime: 10, delta: 1 / 60, conversationState: 'speaking' })
    // Measured from the new speech start at 10 s, not from the old one at 1 s.
    const output = engine.update({ elapsedTime: 11.5, delta: 1 / 60, conversationState: 'speaking' })

    expect(output.boneRotations.Head.y).toBeCloseTo(swayAt(1500), 6)
  })
})

describe('AvatarDynamicsEngine eyes and head together', () => {
  // The eyes do not stray of themselves with these chances.
  beforeEach(() => void vi.spyOn(Math, 'random').mockReturnValue(0.5))
  afterEach(() => void vi.restoreAllMocks())

  const FRAME = 1 / 60
  const look = { yaw: 0.4, pitch: -0.3 }
  /** How far the shapes of the face turn the eyes at their fullest, radians. */
  const fullest = 0.435

  const watch = (eyesAimed: boolean) => {
    const engine = new AvatarDynamicsEngine()
    return Array.from({ length: 240 }, (_, i) => {
      const { blendshapes, boneRotations } = engine.update({
        elapsedTime: i * FRAME,
        delta: FRAME,
        look,
        eyesAimed
      })
      const { Head, Neck, Spine2 } = boneRotations
      return {
        head: { yaw: Head.y + Neck.y + Spine2.y, pitch: -(Head.x + Neck.x + Spine2.x) },
        eyes: {
          yaw: (blendshapes.eyeLookOutLeft - blendshapes.eyeLookOutRight) * fullest,
          pitch: (blendshapes.eyeLookUpLeft - blendshapes.eyeLookDownLeft) * fullest
        },
        lids: blendshapes.eyeBlinkLeft
      }
    })
  }

  it('looks at a thing with the eyes first, and with the head until they are straight again', () => {
    const frames = watch(false)
    for (const { head, eyes } of frames) {
      expect(head.yaw + eyes.yaw).toBeCloseTo(look.yaw, 1)
      expect(head.pitch + eyes.pitch).toBeCloseTo(look.pitch, 1)
    }
    expect(frames[0].eyes.yaw).toBeGreaterThan(0.35)
    expect(frames[239].eyes.yaw).toBeCloseTo(0, 2)
    expect(frames[239].eyes.pitch).toBeCloseTo(0, 2)
  })

  it('leaves the eyes alone where they turn by themselves, and lets the lids go down with them', () => {
    const frames = watch(true)
    for (const { eyes } of frames) {
      expect(eyes.yaw).toBeCloseTo(0, 6)
      expect(eyes.pitch).toBeCloseTo(0, 6)
    }
    expect(frames[0].lids).toBeGreaterThan(0.2)
    expect(frames[90].lids).toBeLessThan(0.02)
  })

  it('takes the same time at any number of frames a second', () => {
    const after = (rate: number) => {
      const engine = new AvatarDynamicsEngine()
      const audioState = { energy: 0.5, lowBand: 0.4, midBand: 0.4, highBand: 0.3, isSpeaking: true }
      let last
      for (let i = 1; i <= rate / 5; i++) {
        last = engine.update({ elapsedTime: i / rate, delta: 1 / rate, look, audioState })
      }
      return last!
    }
    const [slow, fast] = [after(20), after(120)]
    expect(slow.boneRotations.Head.y).toBeCloseTo(fast.boneRotations.Head.y, 6)
    expect(slow.boneRotations.Head.x).toBeCloseTo(fast.boneRotations.Head.x, 6)
    expect(slow.blendshapes.browInnerUp).toBeCloseTo(fast.blendshapes.browInnerUp, 6)
  })
})
