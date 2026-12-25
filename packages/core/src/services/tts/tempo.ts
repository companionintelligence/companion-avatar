import type { LineTimings } from './recordings'

/** Seconds in one piece of sound, two or three beats of the lowest voice, and how far to look for the best fit. */
const piece = 0.03
const reach = 0.01

/**
 * Speech at another speed and the same pitch, for every voice whose sound arrives whole. Half-overlapping pieces are
 * taken from the sound faster or slower than they are laid down. Each is shifted a little, to where it best continues
 * the one before, so that the beats of the voice line up (this is known as WSOLA).
 */
export function atSpeed(sound: Float32Array, rate: number, speed: number): Float32Array {
  const hop = Math.round((piece * rate) / 2)
  const size = hop * 2
  const far = Math.round(reach * rate)
  const fade = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / hop))
  // With silence around it, no piece can reach past its ends.
  const pad = size * 2 + far
  const from = new Float32Array(sound.length + pad * 2)
  from.set(sound, pad)
  const out = new Float32Array(Math.round(sound.length / speed))

  // Six thousand samples a second are enough to compare two pieces by.
  const coarse = Math.max(1, Math.round(rate / 6000))
  /** Where, within `within` of `due`, a piece continues the sound from `next` on. */
  const fit = (due: number, within: number, stride: number, next: number) => {
    let found = due
    let most = -Infinity
    for (let start = due - within; start <= due + within; start += stride) {
      let both = 0
      let own = 1e-9
      for (let i = 0; i < size; i += coarse) {
        const sample = from[start + i]
        both += sample * from[next + i]
        own += sample * sample
      }
      const likeness = both / Math.sqrt(own)
      if (likeness > most) [found, most] = [start, likeness]
    }
    return found
  }

  // The first piece starts half its length early, so that the sound begins at its full strength.
  let start = pad - hop
  for (let put = -hop; put < out.length; put += hop) {
    if (put >= 0) {
      const next = start + hop
      const due = pad - hop + Math.round((put + hop) * speed)
      start = fit(fit(due, far, coarse, next), coarse, 1, next)
    }
    for (let i = Math.max(0, -put); i < size && put + i < out.length; i++)
      out[put + i] += from[start + i] * fade[i]
  }
  return out
}

/** When everything falls once a line is spoken at another speed. */
export function timingsAt(timings: LineTimings, speed: number): LineTimings {
  const scaled = (times?: number[]) => times?.map((time) => time / speed)
  return {
    ...timings,
    wtimes: timings.wtimes.map((time) => time / speed),
    wdurations: timings.wdurations.map((time) => time / speed),
    vtimes: scaled(timings.vtimes),
    vdurations: scaled(timings.vdurations)
  }
}
