import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { COMPANION_PALETTE } from '../orbCatalog'
import { createOrbUniforms } from '../orbUniforms'
import { loudness, MarkMotion } from './markShape'

describe('MarkMotion', () => {
  const visitor = new Vector3(0, 0, 2)
  /** Runs it at a frame rate, with the flow of a mark that thinks. */
  const run = (motion: MarkMotion, uniforms: ReturnType<typeof createOrbUniforms>, seconds: number, dt: number, flow: number) => {
    for (let t = 0; t < seconds; t += dt) {
      uniforms.uFlow.value += flow * dt
      motion.step(uniforms, visitor, dt)
    }
  }

  it('turns toward a listener and responds to the voice', () => {
    const motion = new MarkMotion()
    const uniforms = createOrbUniforms(COMPANION_PALETTE)
    uniforms.uListen.value = 1
    motion.step(uniforms, new Vector3(1, 0, 2), 0.1)
    expect(motion.yaw).toBeGreaterThan(0)
    expect(motion.lean).toBeGreaterThan(0)
    uniforms.uListen.value = 0
    uniforms.uSpeak.value = 1
    uniforms.uWave.value.image.data.fill(220)
    run(motion, uniforms, 0.2, 1 / 60, 1)
    expect(motion.syllable).toBeGreaterThan(0.9)
  })

  it('opens while it listens, and keeps the eyes within its range through blinks and touches', () => {
    const motion = new MarkMotion()
    const uniforms = createOrbUniforms(COMPANION_PALETTE)
    uniforms.uListen.value = 1
    for (let i = 0; i < 1200; i++) {
      uniforms.uPoke.value = i % 200 < 30 ? 1 - (i % 200) / 30 : 0
      run(motion, uniforms, 1 / 60, 1 / 60, 0.45)
      expect(motion.shut).toBeGreaterThanOrEqual(-1)
      expect(motion.shut).toBeLessThanOrEqual(1)
    }
    uniforms.uPoke.value = 0
    run(motion, uniforms, 1, 1 / 60, 0)
    expect(motion.shut).toBeCloseTo(-0.8, 1)
  })

  it('hears silence as 0 and a full wave as 1', () => {
    expect(loudness(new Uint8Array(64).fill(128))).toBe(0)
    expect(loudness(Uint8Array.from({ length: 64 }, (_, i) => 128 + 127 * Math.sin(i)))).toBe(1)
  })
})
