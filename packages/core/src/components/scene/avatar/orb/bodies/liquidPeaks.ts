import { ORB_SPECTRUM_BANDS } from '../orbVoice'

/** The voice's bands on the drop, low to high. They run up both sides of it, from the bottom to the top. */
export const LIQUID_BANDS = 10

/** How hard a peak is pulled to its height, and how fast it stops swinging. It overshoots a little, as a liquid does. */
const STIFFNESS = 420
const DAMPING = 17
/** Steps per frame, so that the springs stay calm when frames are long. */
const STEPS = 4
const LONGEST_FRAME = 0.05

/** The analyser counts in decibels: while a voice sounds, a band hardly falls below this share of its loudest. */
const QUIET = 0.6
/** A band's loudest is forgotten at this rate per second, so that a quiet voice raises the same peaks as a loud one. */
const FORGET = 0.2
const LEAST_LOUD = 0.3

/** The height of the metal's peaks, 0 to about 1: a spring for each band of the voice. */
export class LiquidPeaks {
  readonly heights = new Float32Array(LIQUID_BANDS)
  private readonly speeds = new Float32Array(LIQUID_BANDS)
  private readonly loudest = new Float32Array(LIQUID_BANDS).fill(LEAST_LOUD)

  /** `spectrum` is OrbVoice's row of bytes. `speak` (0..1) is how far the avatar is in its speaking state. */
  step(spectrum: ArrayLike<number>, speak: number, dt: number): void {
    const h = Math.min(dt, LONGEST_FRAME) / STEPS
    for (let band = 0; band < LIQUID_BANDS; band++) {
      const level = this.levelOf(spectrum, band)
      this.loudest[band] = Math.max(level, LEAST_LOUD, this.loudest[band] * Math.exp(-FORGET * dt))
      const above = Math.max(0, (level / this.loudest[band] - QUIET) / (1 - QUIET))
      const target = speak * above * above * (3 - 2 * above)
      for (let i = 0; i < STEPS; i++) {
        this.speeds[band] += (STIFFNESS * (target - this.heights[band]) - DAMPING * this.speeds[band]) * h
        this.heights[band] += this.speeds[band] * h
      }
    }
  }

  private levelOf(spectrum: ArrayLike<number>, band: number): number {
    const first = Math.floor((band * ORB_SPECTRUM_BANDS) / LIQUID_BANDS)
    const end = Math.floor(((band + 1) * ORB_SPECTRUM_BANDS) / LIQUID_BANDS)
    let loudest = 0
    for (let i = first; i < end; i++) loudest = Math.max(loudest, spectrum[i])
    return loudest / 255
  }
}
