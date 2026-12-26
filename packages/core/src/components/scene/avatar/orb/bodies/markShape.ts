import * as THREE from 'three'

import { seededRandom } from '../orbRandom'
import type { OrbUniforms } from '../orbUniforms'

/** Loudness of a row of samples around 128, 0..1. */
export function loudness(wave: ArrayLike<number>): number {
  let sum = 0
  for (let i = 0; i < wave.length; i++) sum += (wave[i] - 128) ** 2
  return Math.min(1, 5 * Math.sqrt(sum / wave.length) / 128)
}

/** How far the whole mark turns after a visitor who walks round it, radians. */
const LOOK_YAW = 1.2
const LOOK_PITCH = 0.7

const follow = (value: number, target: number, rate: number, dt: number) => target + (value - target) * Math.exp(-rate * dt)
const within = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))

export class MarkMotion {
  shut = 0
  syllable = 0
  /** Turned as a whole, radians, and leaning towards the visitor, metres. */
  yaw = 0
  pitch = 0
  lean = 0
  private readonly random = seededRandom(24)
  private lastFlow = Number.NaN
  private blinkIn = 2.4
  private blink = 0

  /** Moves on by `dt` seconds. `visitor` is where the visitor's eyes are, seen from the mark. */
  step(uniforms: OrbUniforms, visitor: THREE.Vector3, dt: number): void {
    const flow = uniforms.uFlow.value
    // The flow starts again from 0 once in a couple of hours.
    const flowed = Math.max(0, flow - (Number.isNaN(this.lastFlow) ? flow : this.lastFlow))
    this.lastFlow = flow
    const think = uniforms.uThink.value
    const listen = uniforms.uListen.value
    const speak = uniforms.uSpeak.value

    const loud = speak * loudness(uniforms.uWave.value.image.data as Uint8Array)
    this.syllable = follow(this.syllable, loud, loud > this.syllable ? 45 : 11, dt)

    this.blinkIn -= flowed
    if (this.blinkIn <= 0) {
      this.blinkIn = 2 + 2 * this.random()
      if (think + speak < 0.3) this.blink = 1
    }
    this.blink = Math.max(0, this.blink - dt * 3.2)

    const poke = uniforms.uPoke.value
    const breath = (1 - speak) * within((uniforms.uScale.value - 1) / 0.03, 1)
    const wide = 0.8 * listen + 0.1 * speak + 0.75 * this.syllable + 0.07 * breath
    const close = Math.max(4 * this.blink * (1 - this.blink), 4 * poke * (1 - poke), 0.42 * think)
    this.shut = close - (1 - close) * wide

    const attention = listen + 0.6 * speak
    const yaw = within(Math.atan2(visitor.x, visitor.z), LOOK_YAW)
    const pitch = -within(Math.atan2(visitor.y, Math.hypot(visitor.x, visitor.z)), LOOK_PITCH)
    const sway = (1 - listen) * (0.04 + 0.05 * Math.sin(flow * 0.6))
    this.yaw = follow(this.yaw, attention * yaw + sway, 5, dt)
    this.pitch = follow(this.pitch, attention * pitch + (1 - listen) * 0.06 * Math.sin(flow * 0.43 + 1), 5, dt)
    this.lean = 0.02 * listen
  }
}
