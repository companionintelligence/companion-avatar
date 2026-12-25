/** From measurements to answers. */
import { ratioName, settingName, type Setting } from './plan'

export type Tried = Setting & { held: boolean }

/** Of the settings that kept up with the screen, the one with the most pixels, and with shadows if there is a choice. */
export const sharpest = <T extends Tried>(tried: T[]): T | undefined =>
  tried
    .filter((one) => one.held)
    .sort((a, b) => b.ratio - a.ratio || Number(b.shadows) - Number(a.shadows))[0]

/** "3× with shadows", or "3× without shadows, 2× with" */
export const verdictFor = (tried: Tried[]): string => {
  const best = sharpest(tried)
  if (!best) return 'nothing keeps up'
  const shaded = best.shadows ? undefined : sharpest(tried.filter((one) => one.shadows))
  return settingName(best) + (shaded ? `, ${ratioName(shaded.ratio)} with` : '')
}

/**
 * The settings of several avatars as one: a setting keeps up if it does for all of them. An avatar that kept up at a heavier
 * one could do this one too, even if something held it up while this one was watched.
 */
export const together = (avatars: Tried[][]): Tried[] =>
  avatars.length === 0
    ? []
    : avatars[0].map(({ ratio, shadows }) => ({
        ratio,
        shadows,
        held: avatars.every((tried) => tried.some((one) => one.held && one.ratio >= ratio && (one.shadows || !shadows)))
      }))

export interface Limit {
  /** How many times over the scene can be drawn in a frame before the screen's rate drops. */
  factor: number
  /** The most drawings in a frame that kept up, and the fewest that did not. */
  held: number
  dropped: number | null
}

export interface Attempt {
  held: boolean
  /** The rate reached, as a share of the screen's. */
  share: number
}

const between = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/**
 * Looks for that limit, for a scene that keeps up when it is drawn once. It starts at `guess`, which is where the time of one
 * drawing puts it, and closes in. Between the last number that kept up and the first that did not, the rate of the latter
 * says how far it went over.
 */
export const findLimit = async (
  guess: number,
  most: number,
  attempt: (drawings: number) => Promise<Attempt>
): Promise<Limit> => {
  let held = 1
  let dropped: number | null = null
  let share = 0
  let next = between(Math.round(guess), 2, most)
  for (let round = 0; round < 6; round++) {
    const result = await attempt(next)
    if (result.held) held = next
    else [dropped, share] = [next, result.share]
    if (held >= most || (dropped !== null && dropped - held <= Math.max(1, held / 8))) break
    next = dropped === null ? Math.min(most, Math.ceil(held * 1.4)) : Math.round((held + dropped) / 2)
  }
  const factor = dropped === null ? held : between(dropped * share, held, dropped)
  return { factor: Number(factor.toFixed(1)), held, dropped }
}
