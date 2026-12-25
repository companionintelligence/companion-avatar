/**
 * The time between frames that is good enough, in milliseconds, whatever the screen: 60 a second. More of them do nothing for
 * someone who stands and talks, a sharper face does. Some phones also go up and down between 60 and 120 by themselves.
 */
const SMOOTH = 1000 / 60
/** The slowest rate that a screen may have by itself, 45 a second. Below it something holds the page back. */
const SLOWEST_SCREEN = 1000 / 45

/** Frames are judged in groups that last this long. */
const GROUP = 250
/** A group that takes longer than it ought to by this much missed a frame. By the second, it missed several. */
const LATE = 1.04
const VERY_LATE = 1.1
/** Late groups add 1 or 2 to the strain, and one on time takes away 2. This much is too much: five very late ones in a row. */
const TOO_MUCH = 10
/** Where the strain starts on a level that is tried out, so that three very late groups are enough. */
const DOUBT = 4
/** With ease: of this many groups, not more than two were late. */
const EASE = 12
/**
 * Where a lighter level does not bring the frames in time, it has to save this share of the time between them to be worth it.
 * Less is chance, or hardly to be seen. It shows after so many groups.
 */
const HELP = 0.15
const PROOF = 3

/** A gap this long is a pause. After one, and after something was loaded, the first frames say nothing. */
const PAUSE = 1000
const SETTLE = 250
/** After a change, frames drawn before it are still on their way to the screen: this many, and for at least this long. */
const ON_THEIR_WAY = 6
const PASS = 100

/** What did not work is tried again after a minute, then after two, four and so on, up to half an hour. */
const FIRST_WAIT = 60_000
const LONGEST_WAIT = 32 * FIRST_WAIT
/** A step down that did not help is tried again sooner than that. Until then nothing can make the drawing easier. */
const LONGEST_WAIT_DOWN = 4 * FIRST_WAIT
/**
 * After a step down that helped, the way up is free again this soon. Perhaps something else slowed the device down for a
 * moment, and a coarse picture should not outlast that by a minute. If it was the drawing, one try shows it.
 */
const SOON = 5000
/** What went well for so many times the last wait, or for this long, starts over: an app may be open for days. */
const FORGET_TIMES = 25
const FORGET = 10 * 60_000

/** Holds back something that did not work: for `first` at first, and longer each time it fails again. */
class Patience {
  until: number
  private wait: number
  private first: number
  private longest: number

  constructor(until = 0, first = FIRST_WAIT, longest = LONGEST_WAIT) {
    this.until = until
    this.wait = until > 0 ? first : 0
    this.first = first
    this.longest = longest
  }

  fail(now: number) {
    const well = now - this.until
    if (well > Math.min(FORGET, FORGET_TIMES * this.wait)) this.wait = this.first
    else if (well >= 0) this.wait = Math.min(Math.max(2 * this.wait, FIRST_WAIT), this.longest)
    this.until = now + this.wait
  }
}

/** A change of level that is on trial. */
interface Step {
  from: number
  /** The time between frames before it. */
  pace: number
}

const median = (paces: number[]) => [...paces].sort((a, b) => a - b)[paces.length >> 1]

/**
 * Finds the finest level a device can draw, from nothing but the time between frames.
 *
 * It goes up a level when the frames came in time for three seconds, and down when they come late for more than one. A step
 * up that turns out to be too much is taken back within a second. A step down that does not help is taken back too, because
 * then it is not the drawing that takes the time: in Low Power Mode a phone shows 30 frames a second whatever is on them.
 * That rate then counts as good enough, until it gets faster by itself.
 *
 * A pause makes one group of frames late, or two. That is never enough to change anything. A second or two of other work is,
 * because from here it looks like too much to draw. So the way back up is free again a few seconds after a step down.
 */
export class PictureGovernor {
  /** The level to draw at, 0 for the lightest. */
  level: number
  /** The level that was last seen to work, once there is one. */
  proven: number | undefined

  private work: readonly number[]
  private step: Step | undefined
  /** Holds back the levels from `tooMuch` up. */
  private up: Patience
  private tooMuch: number
  /** Holds back every step up after a step down that helped. */
  private back = new Patience(0, SOON)
  /** Holds back steps down, once one did not help. */
  private down = new Patience(0, FIRST_WAIT, LONGEST_WAIT_DOWN)
  /** The time between frames where no lighter level makes it shorter. 0 while there is no such limit. */
  private limit = 0

  /** Whether each of the last groups was in time. */
  private inTime: boolean[] = []
  private strain = 0
  /** The mean time between frames in each group since the strain began, or since a step. */
  private paces: number[] = []
  private quicker = 0

  private last = NaN
  /** Frames are looked at again after this time, and after so many of them. */
  private listen = 0
  private skip = 0
  private from = 0
  private frames = 0
  /** The shortest time between two frames so far. The screen cannot be slower than that. */
  private quickest = Infinity

  /** `work` is about how much there is to draw at each level. No level above the first is tried before `upFrom`. */
  constructor(work: readonly number[], level: number, upFrom = 0) {
    this.work = work
    this.level = level
    this.up = new Patience(upFrom)
    this.tooMuch = level + 1
  }

  /** Whether the next level was too much, not long ago. */
  isFull(now: number): boolean {
    return this.level + 1 >= this.tooMuch && now < this.up.until
  }

  /** Forgets the frames so far. For anything that takes time and is not drawing, like an avatar that was loaded. */
  pause(now: number) {
    this.restart(now, SETTLE)
  }

  /** There are other levels now, because the window or the screen changed. */
  setLevels(work: readonly number[], level: number, now: number) {
    // Whatever was too much is as far above the level now as it was before.
    this.tooMuch += level - this.level
    this.work = work
    this.level = level
    this.proven = undefined
    this.step = undefined
    this.pause(now)
  }

  /** Has to be told when a frame starts. Returns whether `level` changed, which is meant for this frame then. */
  frame(now: number): boolean {
    const gap = now - this.last
    this.last = now
    if (gap < PAUSE) this.quickest = Math.min(this.quickest, gap)
    else this.pause(now)
    if (now <= this.listen || this.skip > 0) {
      this.skip--
      this.from = now
      return false
    }
    this.frames++
    if (now - this.from < GROUP) return false

    const pace = (now - this.from) / this.frames
    const { level } = this
    this.from = now
    this.frames = 0
    this.judge(pace, now)
    return this.level !== level
  }

  /** Takes in the mean time between the frames of another group. */
  private judge(pace: number, now: number) {
    const goal = Math.max(SMOOTH, this.limit)
    const late = pace > goal * VERY_LATE ? 2 : pace > goal * LATE ? 1 : 0
    this.strain = Math.max(0, this.strain + (late || -2))
    this.inTime = [...this.inTime, late === 0].slice(-EASE)
    this.paces = [...this.paces, pace].slice(-EASE)

    if (this.step && this.step.from > this.level) {
      if (this.paces.length >= PROOF) this.judgeStepDown(this.step, goal, now)
      return
    }
    if (this.strain >= TOO_MUCH) {
      this.relieve(goal, now)
      return
    }
    if (this.strain === 0) {
      this.step = undefined
      this.paces = []
    }

    // Three groups in a row, because the one in which the rate changes has some of both.
    this.quicker = pace < 0.9 * this.limit ? this.quicker + 1 : 0
    if (this.quicker === PROOF) {
      this.limit = 0
      this.pause(now)
      return
    }
    // Slower than any screen: a power saving mode, or a device with other things to do. Neither calls for more.
    if (goal > SLOWEST_SCREEN || this.inTime.length < EASE || this.inTime.filter(Boolean).length < EASE - 2) return
    this.proven = this.level
    if (this.level === this.work.length - 1 || now < this.back.until || this.isFull(now)) return
    this.go(this.level + 1, now, { from: this.level, pace })
  }

  /** The frames come late: goes back from a level on trial, or tries a lighter one. */
  private relieve(goal: number, now: number) {
    const pace = median(this.paces)
    if (this.step) {
      this.tooMuch = this.level
      this.up.fail(now)
      // So soon it can only be the first step up after a step down. Then it was the drawing that was too much.
      if (now - this.back.until < EASE * GROUP) this.back.fail(now)
      this.go(this.step.from, now)
    } else if (pace < SLOWEST_SCREEN && pace < this.quickest * LATE) {
      // A frame every 20 ms and never sooner is a screen with 50 a second. A device that is too slow is in time now and then.
      this.limit = pace
      this.pause(now)
    } else if (this.level > 0 && now >= this.down.until) {
      this.go(this.atMost((this.work[this.level] * goal) / pace), now, { from: this.level, pace })
    }
  }

  private judgeStepDown({ from, pace: before }: Step, goal: number, now: number) {
    const pace = median(this.paces)
    const half = this.atMost(this.work[from] / 2)
    if (pace <= goal * LATE || pace < before * (1 - HELP)) {
      this.back.fail(now)
      this.proven = this.level
      this.step = undefined
    } else if (half < this.level) {
      this.go(half, now, { from, pace: before })
    } else {
      // Half as much to draw makes no difference.
      this.limit = Math.max(before, pace)
      this.down.fail(now)
      this.go(from, now)
    }
  }

  /** The finest level with no more work than this. */
  private atMost(work: number) {
    return Math.max(0, this.work.filter((of) => of <= work).length - 1)
  }

  private go(level: number, now: number, step?: Step) {
    this.level = level
    this.step = step
    this.restart(now, PASS)
    this.skip = ON_THEIR_WAY
  }

  private restart(now: number, deaf: number) {
    this.strain = this.step && this.step.from < this.level ? DOUBT : 0
    this.paces = []
    this.inTime = []
    this.quicker = 0
    this.listen = now + deaf
    this.from = now
    this.frames = 0
  }
}
