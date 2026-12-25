import { ORB_SPECTRUM_BANDS } from './orbVoice'

/**
 * The shape of a mouth, from the sound it makes: for a drawn avatar that has one.
 *
 * A voice has two loud places in its spectrum. The lower one rises as the jaw drops (from "ee" and "oo" to "ah"), the
 * upper one falls as the lips round (from "ee" to "oo"). Their exact places need a finer spectrum than ours, so this
 * compares how strong the ranges are in which they move.
 */
export interface MouthShape {
  /** The jaw, 0 closed to 1 wide open. */
  open: number
  /** The lips drawn apart, as in "ee" and "s". */
  wide: number
  /** The lips pushed forward, as in "oo". */
  round: number
}

const unit = (value: number): number => Math.min(1, Math.max(0, value))
const ramp = (value: number, from: number, to: number): number => unit((value - from) / (to - from))

/** The mean level between two frequencies, 0..1. The rows of OrbVoice go from 80 to 8000 Hz, evenly to the ear. */
function level(spectrum: ArrayLike<number>, from: number, to: number): number {
  const band = (hertz: number) => Math.round((ORB_SPECTRUM_BANDS * Math.log(hertz / 80)) / Math.log(100))
  let sum = 0
  for (let i = band(from); i < band(to); i++) sum += spectrum[i]
  return sum / (band(to) - band(from)) / 255
}

/** `voice` is how loud it is and `hiss` how much of it is s, f or t, both 0..1. */
export function mouthShape(spectrum: ArrayLike<number>, voice: number, hiss: number): MouthShape {
  const sounding = ramp(voice, 0.03, 0.2)
  const low = level(spectrum, 200, 500)
  const jaw = level(spectrum, 650, 1100)
  const back = level(spectrum, 1100, 1700)
  const front = level(spectrum, 1900, 3200)
  const dropped = ramp(jaw - low, -0.2, 0.05)
  const spread = ramp(front - back, -0.08, 0.12)
  const rounded = ramp(low - 0.5 * (jaw + front), 0.12, 0.32)
  return {
    open: sounding * (0.25 + 0.75 * dropped) * (0.35 + 0.65 * unit(1.3 * voice)) * (1 - 0.6 * unit(hiss)),
    wide: sounding * Math.max(spread * (1 - rounded), unit(hiss)),
    round: sounding * rounded * (1 - spread) * (1 - unit(hiss))
  }
}
