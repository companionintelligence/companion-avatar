import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { blinkAt, HologramFace, type FaceInput } from './hologramFace'
import { readHologram } from './hologramFile'

const FILE = fileURLToPath(new URL('../../../../../../../../assets/avatars/drawn/hologram-01.bin', import.meta.url))
const bytes = () => new Uint8Array(readFileSync(FILE)).buffer

describe('the hologram file', () => {
  it('holds a whole head: every index has its point, and every shape moves some of the face', () => {
    const file = readHologram(bytes())
    expect(file.places).toHaveLength(3 * (file.moving + file.still))
    expect(file.offsets).toHaveLength(3 * file.moving * file.shapes.length)
    expect(file.reach).toHaveLength(file.shapes.length)
    expect(file.veilTriangles.length % 3).toBe(0)
    expect(Math.max(...file.veilTriangles)).toBeLessThan(file.veil)
    file.shapes.forEach((name, shape) => {
      const moved = file.offsets.some((value, i) => Math.floor(i / 3) % file.shapes.length === shape && Math.abs(value) > 100)
      expect(moved, name).toBe(true)
      expect(file.reach[shape], name).toBeLessThan(0.05)
    })
  })

  it('is refused when it is cut short, or a web page', () => {
    expect(() => readHologram(bytes().slice(0, 100_000))).toThrow('cut short')
    expect(() => readHologram(new TextEncoder().encode('<!doctype html><html></html>').buffer as ArrayBuffer)).toThrow('not a hologram')
    expect(() => readHologram(new ArrayBuffer(0))).toThrow('not a hologram')
  })
})

describe('the hologram\'s face', () => {
  it('blinks some fourteen times a minute, quickly, and is awake for the rest', () => {
    let shut = 0
    let blinks = 0
    let before = 0
    const minutes = 10
    for (let t = 0; t < 60 * minutes; t += 0.01) {
      const now = blinkAt(t)
      expect(now).toBeGreaterThanOrEqual(0)
      expect(now).toBeLessThanOrEqual(1)
      if (now > 0) shut++
      if (now > 0 && before === 0) blinks++
      before = now
    }
    expect(blinks / minutes).toBeGreaterThan(12)
    expect(blinks / minutes).toBeLessThan(20)
    expect(shut / (60 * minutes * 100)).toBeLessThan(0.1)
  })

  const quiet: FaceInput = {
    listen: 0, think: 0, speak: 0, poke: 0, voice: 0, mouth: { open: 0, wide: 0, round: 0 }, flow: 0, viewerYaw: 0, viewerPitch: 0
  }
  const after = (input: Partial<FaceInput>, seconds: number) => {
    const face = new HologramFace()
    let pose = face.step({ ...quiet, ...input }, 1 / 60)
    for (let t = 0; t < seconds; t += 1 / 60) pose = face.step({ ...quiet, ...input }, 1 / 60)
    return { ...pose }
  }

  it('looks at the visitor: head and eyes together arrive there, and never turn further than a neck does', () => {
    const beside = after({ viewerYaw: 0.5 }, 3)
    expect(beside.yaw + beside.eyeYaw).toBeCloseTo(0.5, 1)
    const behind = after({ viewerYaw: 3 }, 3)
    expect(behind.yaw).toBeLessThanOrEqual(0.6)
    expect(behind.eyeYaw).toBeLessThanOrEqual(0.42)
  })

  it('looks away while it thinks', () => {
    for (const flow of [0, 2, 5]) {
      const pose = after({ think: 1, flow }, 3)
      expect(pose.yaw + pose.eyeYaw).toBeGreaterThan(0.15)
      expect(pose.pitch + pose.eyePitch).toBeGreaterThan(0.2)
    }
  })
})
