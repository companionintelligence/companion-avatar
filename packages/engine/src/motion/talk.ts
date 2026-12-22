/** A stretch of the talking clip in which the hands are up, seconds. */
export interface Phrase {
  from: number
  to: number
}

export interface Talking {
  speaking: boolean
  /** Seconds until the line ends, where that is known. */
  left: number
  /** How much of the time the hands join in, and how far they go, 0 to 1. */
  often: number
  size: number
}

/** Seconds the hands take to come up, and to go down again once the line is over. */
const rise = 0.45
const fall = 0.6
/** Not worth lifting a hand for less. */
const least = 1.1

/**
 * Hands that go with speech. The talking clip is half a minute of somebody talking to nobody: this takes one
 * of its gestures at a time, one that fits what is left of the line, and lets the hands rest in between.
 */
export class Talk {
  private readonly phrases: readonly Phrase[]
  private readonly random: () => number
  private now?: Phrase
  private last?: Phrase
  private time = 0
  private wait = 0
  private speaking = false
  private share = 0

  constructor(phrases: readonly Phrase[], random: () => number = Math.random) {
    this.phrases = phrases
    this.random = random
  }

  /** The moment of the talking clip to show, and how much of it. */
  update(dt: number, { speaking, left, often, size }: Talking): { time: number; share: number } {
    if (speaking && !this.speaking) this.wait = 0.1 + 0.35 * this.random()
    this.speaking = speaking
    this.wait -= dt
    if (this.now) {
      this.time += dt
      if (this.time >= this.now.to) {
        this.now = undefined
        this.wait = (0.3 + 3.2 * (1 - often)) * (0.5 + this.random())
      }
    }
    if (speaking && !this.now && this.wait <= 0 && left >= least) this.begin(left)
    // A line that ends early takes the hands with it.
    const on = this.now && speaking && left > fall / 2 ? size : 0
    this.share += Math.min(1, (dt / (on > this.share ? rise : fall)) * 2.2) * (on - this.share)
    if (!speaking && this.share < 0.01) this.now = undefined
    return { time: this.time, share: this.share }
  }

  private begin(left: number) {
    const fresh = this.phrases.filter((phrase) => phrase !== this.last)
    const length = ({ from, to }: Phrase) => to - from
    const fitting = fresh.filter((phrase) => length(phrase) <= left + 0.4)
    const short = fresh.reduce((best, phrase) => (length(phrase) < length(best) ? phrase : best), fresh[0])
    this.now = fitting.length ? fitting[Math.floor(this.random() * fitting.length)] : short
    this.last = this.now
    this.time = this.now?.from ?? 0
  }
}
