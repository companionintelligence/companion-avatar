/** Arithmetic on the times between frames, in milliseconds. */

const RATES = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 300, 360]

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)

export const mean = (values: number[]): number => sum(values) / values.length

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const half = sorted.length >> 1
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}

/** The mean of the slowest hundredth of the frames, and of at least one. */
export const slowestHundredth = (values: number[]): number =>
  mean([...values].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(values.length / 100))))

/**
 * The pictures per second a screen shows, from the frames of a page that has nothing to do. Safari's clock only counts whole
 * milliseconds, so this takes the mean of the frames near the median. A frame that is a little late makes the next one short,
 * which puts that mean off by a few hundredths, so it settles on the usual rate if there is one that close.
 */
export const screenRate = (idle: number[]): number => {
  const middle = median(idle)
  const rate = 1000 / mean(idle.filter((time) => Math.abs(time - middle) < middle * 0.35))
  const usual = RATES.reduce((best, other) => (Math.abs(other - rate) < Math.abs(best - rate) ? other : best))
  return Math.abs(rate / usual - 1) < 0.05 ? usual : Math.round(rate)
}

/** Faster than any screen. A browser that shows so many does not wait for one. */
const FASTEST_SCREEN = 400

/** The frames a second that a setting has to reach: the screen's, or 60 in a browser that does not wait for the screen. */
export const rateToReach = (idle: number): number => (idle > FASTEST_SCREEN ? 60 : idle)

/** How many pictures the screen had to show twice, because no new one was ready. */
export const missedFrames = (times: number[], rate: number): number =>
  sum(times.map((time) => Math.max(0, Math.round((time * rate) / 1000) - 1)))

export interface Pace {
  frames: number
  /** Pictures per second. */
  rate: number
  median: number
  slowest: number
  missed: number
}

const round = (value: number, places = 1): number => Number(value.toFixed(places))

export const paceOf = (times: number[], rate: number): Pace => ({
  frames: times.length,
  rate: round(1000 / mean(times)),
  median: round(median(times), 2),
  slowest: round(slowestHundredth(times), 2),
  missed: missedFrames(times, rate)
})

/** One miss in thirty is a hiccup of the system. More than that is a setting that is too much for the device. */
export const keepsUp = ({ frames, missed }: Pace): boolean => missed <= Math.max(1, (frames + missed) / 30)

/** How many milliseconds after a frame the chip may still be busy with it. Up to three frames are usual. Later, its queue grows. */
export const mostBehind = (rate: number): number => Math.max(100, 3500 / rate)

/** No frame is much shorter than its drawing. If one seems to be, something else held up the drawing while it was timed. */
export const wasHeldUp = (drawing: number, { median }: Pace): boolean => drawing > 1.5 * median

/**
 * The time of one drawing, from runs of more and more drawings until a run takes `enough`. Then a clock that only counts whole
 * milliseconds is good enough. Each run is done twice, because something else may hold one of them up.
 */
export const timeOfOne = (run: (drawings: number) => number, enough: number, most = 1000): number => {
  let drawings = 1
  for (;;) {
    const time = Math.min(run(drawings), run(drawings))
    if (time >= enough || drawings >= most) return time / drawings
    drawings = Math.min(most, Math.ceil(drawings * Math.min(16, (1.5 * enough) / Math.max(time, 1))))
  }
}
