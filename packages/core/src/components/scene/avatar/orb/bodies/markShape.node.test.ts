import { Vector3, Vector4 } from 'three'
import { describe, expect, it } from 'vitest'

import { COMPANION_PALETTE } from '../orbCatalog'
import { createOrbUniforms } from '../orbUniforms'
import { hoopCurve, LOGO_HOOPS, loudness, MARK_TILES, markHoops, MarkMotion, tileGeometry } from './markShape'

describe('the funnel', () => {
  it('passes through the four circles of the logo', () => {
    const curve = hoopCurve(LOGO_HOOPS)
    LOGO_HOOPS.forEach(({ radius, shift, depth, turn }, v) => {
      const at = new Vector4(1, v, v ** 2, v ** 3).applyMatrix4(curve)
      ;[radius, shift, depth, turn].forEach((value, i) => expect(at.getComponent(i)).toBeCloseTo(value, 5))
    })
  })

  it('is the logo when it looks aside, and nearly closed when its iris shuts', () => {
    markHoops(1, 0).forEach((hoop, i) => expect(hoop.radius).toBeCloseTo(LOGO_HOOPS[i].radius, 10))
    const [rim, , , opening] = markHoops(0, 1)
    expect(rim.radius).toBe(1)
    expect(opening.radius).toBeLessThan(0.02)
  })
})

describe('a tile', () => {
  it('is a closed box: every edge has a triangle on both sides, and all of them face outwards', () => {
    const geometry = tileGeometry(4, 3, 2)
    const [position, normal, index] = [geometry.getAttribute('position'), geometry.getAttribute('normal'), geometry.getIndex()!]
    // The shader moves each point along its normal: this is the box with round edges it draws.
    const corner = (i: number) => new Vector3().fromBufferAttribute(position, i).addScaledVector(new Vector3().fromBufferAttribute(normal, i), 0.2)
    const name = (p: Vector3) => p.toArray().map((x) => Math.round(x * 1e4)).join()
    const edges = new Map<string, number>()
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => corner(index.getX(t + k)))
      const facing = b.clone().sub(a).cross(c.clone().sub(a))
      if (facing.length() < 1e-9) continue
      expect(facing.dot(a.clone().add(b).add(c))).toBeGreaterThan(0)
      for (const [from, to] of [[a, b], [b, c], [c, a]]) {
        const [there, back] = [`${name(from)} ${name(to)}`, `${name(to)} ${name(from)}`]
        if (edges.has(back)) edges.set(back, edges.get(back)! - 1)
        else edges.set(there, (edges.get(there) ?? 0) + 1)
      }
    }
    expect([...edges.values()].filter((open) => open !== 0)).toEqual([])
  })
})

describe('MarkMotion', () => {
  const visitor = new Vector3(0, 0, 2)
  /** Runs it at a frame rate, with the flow of a mark that thinks. */
  const run = (motion: MarkMotion, uniforms: ReturnType<typeof createOrbUniforms>, seconds: number, dt: number, flow: number) => {
    for (let t = 0; t < seconds; t += dt) {
      uniforms.uFlow.value += flow * dt
      motion.step(uniforms, visitor, dt)
    }
  }

  it.each([1 / 60, 1 / 20, 0.5])('locks its rings on whole tiles, in steps of %f seconds', (dt) => {
    const motion = new MarkMotion()
    const uniforms = createOrbUniforms(COMPANION_PALETTE)
    uniforms.uThink.value = 1
    run(motion, uniforms, 20, dt, 1.9)
    run(motion, uniforms, 20, dt, 0)
    const steps = motion.turns.map((turn) => turn / ((2 * Math.PI) / MARK_TILES))
    for (const step of steps) expect(step).toBeCloseTo(Math.round(step), 2)
    expect(steps.some((step) => Math.abs(step) > 10)).toBe(true)
  })

  it('opens while it listens, and keeps the iris within its range through blinks and touches', () => {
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
