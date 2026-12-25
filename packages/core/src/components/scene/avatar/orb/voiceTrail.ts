import * as THREE from 'three'

import { ORB_SPECTRUM_BANDS } from './orbVoice'
import type { OrbUniforms } from './orbUniforms'

/** How much of the flow phase the trail remembers, and in how many steps. */
export const TRAIL_LENGTH = 1.6
const COLUMNS = 64
const STEP = TRAIL_LENGTH / COLUMNS

const GROUPS = [
  [10, 30],
  [30, 46],
  [46, 63]
] as const
const FLOOR = 0.64
const FORGET = 0.12

const mean = (spectrum: ArrayLike<number>, from: number, to: number) => {
  let sum = 0
  for (let band = from; band < to; band++) sum += spectrum[band]
  return sum / (to - from) / 255
}

export class VoiceTrail {
  readonly texture: THREE.DataTexture
  /** Low, middle and high voice and the whole, 0..1, now. */
  readonly now = new Float32Array(4)
  private readonly data = new Uint8Array(COLUMNS * 4)
  private readonly loudest = new Float32Array(3).fill(0.15)
  private last = 0

  constructor() {
    this.texture = new THREE.DataTexture(this.data, COLUMNS, 1, THREE.RGBAFormat)
    this.texture.wrapS = THREE.RepeatWrapping
    this.texture.minFilter = THREE.LinearFilter
    this.texture.magFilter = THREE.LinearFilter
  }

  update(uniforms: OrbUniforms, seconds: number): void {
    const spectrum = uniforms.uSpectrum.value.image.data as Uint8Array
    if (spectrum.length !== ORB_SPECTRUM_BANDS) return
    GROUPS.forEach(([from, to], i) => {
      const level = mean(spectrum, from, to)
      this.loudest[i] = Math.max(level, 0.15, this.loudest[i] - FORGET * seconds)
      const above = (level / this.loudest[i] - FLOOR) / (1 - FLOOR)
      this.now[i] = Math.min(1, Math.max(0, above))
    })
    this.now[3] = 0.6 * this.now[0] + 0.4 * this.now[1]
    const phase = uniforms.uFlow.value
    if (phase < this.last || phase > this.last + TRAIL_LENGTH) this.last = phase
    const until = Math.ceil(phase / STEP) + 1
    for (let column = Math.floor(this.last / STEP); column <= until; column++) {
      const at = (column % COLUMNS) * 4
      for (let i = 0; i < 4; i++) this.data[at + i] = Math.round(255 * this.now[i])
    }
    this.last = phase
    this.texture.needsUpdate = true
  }
}
