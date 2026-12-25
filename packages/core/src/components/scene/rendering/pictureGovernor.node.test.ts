import { describe, expect, it } from 'vitest'

import { PictureGovernor } from './pictureGovernor'

const MINUTE = 60_000

interface Device {
  /** Frames a second of the screen, or of the page where something holds it back. */
  screen?: number | ((at: number) => number)
  /** Milliseconds it takes to draw one unit of work. */
  speed?: number | ((at: number) => number)
  /** Milliseconds each frame takes that no level changes, while the page works on it. */
  script?: number
  /** How many frames may be on their way to the screen. With one, a frame that is late waits for the next refresh. */
  queue?: number
  /** Extra milliseconds before a frame at this time, for a pause. */
  stall?: (at: number) => number
  /** What the browser says the time is. */
  clock?: (now: number) => number
}

const at = (value: number | ((at: number) => number), time: number) => (typeof value === 'function' ? value(time) : value)

/**
 * Lets a governor watch a device for a while: a page that draws a frame at every refresh of the screen, unless the last one
 * is not done yet. Returns every change of level, and when the frames came.
 */
const watch = (governor: PictureGovernor, work: number[], ms: number, device: Device, start = 0) => {
  const { screen = 60, speed = 1, script = 1, queue = 2, stall = () => 0, clock = (now) => now } = device
  const changes: { at: number; level: number }[] = []
  const frames: number[] = []
  /** When the last frames are drawn, as many as may be on their way. */
  let done: number[] = Array(queue).fill(0)
  let now = start
  while (now < start + ms) {
    frames.push(now)
    if (governor.frame(clock(now))) changes.push({ at: now - start, level: governor.level })
    done = [...done.slice(1), Math.max(now + script, done[queue - 1]) + work[governor.level] * at(speed, now)]
    const refresh = 1000 / at(screen, now)
    const ready = Math.max(now + script + stall(now), done[0])
    now += refresh * Math.max(1, Math.ceil((ready - now) / refresh - 0.001))
  }
  return { changes, frames, end: now }
}

/** The work of six levels: pixel ratios 1, 1.5, 2, 2.5 and 3 on a phone, and 3 with shadows. */
const PHONE = [2, 3.3, 5, 7.3, 10, 12]
const START = 1
const TOP = PHONE.length - 1

/** For how long the picture was coarser than at a level, in a run of `ms` that began at `start`. */
const coarser = (than: number, changes: { at: number; level: number }[], start: number, ms: number) =>
  [{ at: 0, level: start }, ...changes].reduce((sum, { at, level }, i) => sum + (level < than ? (changes[i]?.at ?? ms) - at : 0), 0)

/** Frames a second in the last `ms` of a run. */
const rate = (frames: number[], ms: number) => {
  const last = frames.filter((frame) => frame > frames[frames.length - 1] - ms)
  return ((last.length - 1) * 1000) / (last[last.length - 1] - last[0])
}

describe('a device with power to spare', () => {
  it.each([60, 120, 50, 75, 90, 144])('goes up to the best level on a screen with %i frames a second, and stays', (screen) => {
    const governor = new PictureGovernor(PHONE, START)
    const { changes } = watch(governor, PHONE, 30 * MINUTE, { screen, speed: 0.4 })
    expect(changes.map(({ level }) => level)).toEqual([2, 3, 4, 5])
    expect(changes[3].at).toBeLessThan(20_000)
    expect(governor.proven).toBe(TOP)
  })

  it.each([60, 50])('is not misled by Safari, which counts whole milliseconds, on a screen with %i frames a second', (screen) => {
    const governor = new PictureGovernor(PHONE, START)
    const { changes } = watch(governor, PHONE, 30 * MINUTE, { screen, speed: 0.4, clock: Math.round })
    expect(changes.map(({ level }) => level)).toEqual([2, 3, 4, 5])
  })

  it('waits until a level was held for three seconds before it tries the next', () => {
    const { changes } = watch(new PictureGovernor(PHONE, START), PHONE, MINUTE, { speed: 0.4 })
    changes.forEach(({ at }, i) => expect(at - (changes[i - 1]?.at ?? 0)).toBeGreaterThan(3000))
  })
})

// It goes down, and tries once more a few seconds later, in case something else had slowed it down.
describe('a device with too much to draw', () => {
  it.each([
    ['a little', 1.9],
    ['far', 5]
  ])('goes down from a level that is %s too much to one that it can hold', (_label, speed) => {
    const governor = new PictureGovernor(PHONE, TOP)
    const { changes, frames } = watch(governor, PHONE, 30_000, { speed })
    const holds = PHONE.filter((work) => work * speed < 1000 / 60).length - 1
    expect(governor.level).toBe(holds)
    expect(governor.proven).toBe(holds)
    expect(changes.length).toBeLessThanOrEqual(3)
    expect(changes[0].at).toBeLessThan(2500)
    expect(rate(frames, 5000)).toBeGreaterThan(59)
  })

  it('does so too where every late frame waits for the next refresh, which makes it look slower than it is', () => {
    const governor = new PictureGovernor(PHONE, TOP)
    const first = watch(governor, PHONE, 30_000, { speed: 3, queue: 1 })
    // It holds more than it goes down to, and finds that on the way back.
    expect(first.changes.map(({ level }) => level)).toEqual([1, 2, 3, 2])
    expect(rate(first.frames, 5000)).toBeGreaterThan(59)
    watch(governor, PHONE, 2 * MINUTE, { speed: 3, queue: 1 }, first.end)
    expect(governor.level).toBe(2)
  })

  // Browsers let several frames pile up before the graphics card, so a lighter picture shows in the pace only after those.
  it.each([
    ['a little', 1.9],
    ['far', 5]
  ])('is not misled by the frames that are still on their way, when there was %s too much to draw', (_label, speed) => {
    const governor = new PictureGovernor(PHONE, TOP)
    const { changes, frames } = watch(governor, PHONE, 30_000, { speed, queue: 6 })
    expect(governor.level).toBe(PHONE.filter((work) => work * speed < 1000 / 60).length - 1)
    expect(changes.length).toBeLessThanOrEqual(3)
    expect(rate(frames, 5000)).toBeGreaterThan(59)
  })

  it('takes the lightest level where even that is too much, but much better', () => {
    const governor = new PictureGovernor(PHONE, 2)
    // Like a computer that draws without a graphics card: 8 frames a second at first, 20 at the end.
    const { changes } = watch(governor, PHONE, MINUTE, { speed: 25, queue: 6 })
    expect(changes.map(({ level }) => level)).toEqual([0])
  })

  it('finds the best one also where the next lighter one is no help, because shadows cost nothing there', () => {
    const governor = new PictureGovernor([1.5, 2.8, 4.6, 5.5], 3)
    const { changes, end } = watch(governor, [1.5, 2.8, 4.6, 4.6], MINUTE, { speed: 4.2 })
    expect(changes.map(({ level }) => level)).toEqual([2, 0, 1, 2, 1])
    expect(changes[2].at).toBeLessThan(10_000)
    expect(governor.isFull(end)).toBe(true)
  })

  // Every frame then waits for the same number of refreshes, so they come as evenly as on a slow screen. But the screen has
  // shown quicker ones, before the avatar was there.
  it.each([100, 144, 165, 240])('does so too on a screen with %i frames a second', (screen) => {
    const speed = (at: number) => (at < 1000 ? 0.1 : 1.55)
    const governor = new PictureGovernor(PHONE, TOP)
    const { changes, frames } = watch(governor, PHONE, 30_000, { screen, speed, queue: 1 })
    expect(governor.level).toBeLessThan(TOP)
    expect(changes.length).toBeLessThanOrEqual(4)
    expect(rate(frames, 5000)).toBeGreaterThan(59)
  })

  it('stays at the lightest level where even that is too much', () => {
    const governor = new PictureGovernor(PHONE, START)
    const { changes } = watch(governor, PHONE, 20 * MINUTE, { speed: 12 })
    expect(governor.level).toBe(0)
    expect(changes).toHaveLength(1)
  })

  it('takes back a step up that is too much within a second, and leaves it for a minute', () => {
    const governor = new PictureGovernor(PHONE, 2)
    const { changes } = watch(governor, PHONE, 1.8 * MINUTE, { speed: 2.6 })
    expect(changes.map(({ level }) => level)).toEqual([3, 2, 3, 2])
    expect(changes[1].at - changes[0].at).toBeLessThan(1000)
    expect(changes[2].at - changes[1].at).toBeGreaterThan(MINUTE)
    expect(changes[3].at - changes[2].at).toBeLessThan(1000)
  })

  it('tries less and less often, so that the picture does not keep changing', () => {
    const { changes } = watch(new PictureGovernor(PHONE, 2), PHONE, 120 * MINUTE, { speed: 2.6 })
    const tries = changes.filter(({ level }) => level === 3).map(({ at }) => at / MINUTE)
    expect(tries.length).toBeLessThanOrEqual(8)
    expect(changes).toHaveLength(2 * tries.length)
    tries.slice(2).forEach((at, i) => expect(at - tries[i + 1]).toBeGreaterThan(Math.min(32, 1.9 * (tries[i + 1] - tries[i]))))
  })
})

describe('a page that something else holds back', () => {
  const lowPower = (from: number, to = Infinity) => (at: number) => (at >= from && at < to ? 30 : 60)

  it('sees that a lighter picture does not help in Low Power Mode, and goes back to the level it had', () => {
    const governor = new PictureGovernor(PHONE, START)
    const { changes } = watch(governor, PHONE, 10 * MINUTE, { speed: 0.4, screen: lowPower(MINUTE) })
    const after = changes.filter(({ at }) => at > MINUTE)
    expect(after).toHaveLength(2)
    expect(after[1].at - MINUTE).toBeLessThan(3500)
    expect(governor.level).toBe(TOP)
  })

  it('asks for no more in Low Power Mode, and goes on once it ends', () => {
    const governor = new PictureGovernor(PHONE, START)
    const saving = watch(governor, PHONE, 5 * MINUTE, { speed: 0.4, screen: 30 })
    expect(governor.level).toBe(START)
    expect(governor.proven).toBeUndefined()
    expect(saving.changes.length).toBeLessThanOrEqual(3)
    const { changes } = watch(governor, PHONE, MINUTE, { speed: 0.4 }, saving.end)
    expect(changes.map(({ level }) => level)).toEqual([2, 3, 4, 5])
  })

  it('leaves the picture alone where the page itself is what takes the time', () => {
    const governor = new PictureGovernor(PHONE, 3)
    const { changes } = watch(governor, PHONE, 10 * MINUTE, { speed: 0.4, script: 24 })
    expect(governor.level).toBe(3)
    expect(changes.length).toBeLessThanOrEqual(3)
  })

  it('does not make the picture coarser for a saving that one can hardly see, or that is chance', () => {
    const governor = new PictureGovernor(PHONE, 3)
    // 30 frames a second, and 34 with less to draw.
    const stall = () => (governor.level < 3 ? 28 : 32)
    watch(governor, PHONE, MINUTE, { screen: 240, speed: 0.4, stall })
    expect(governor.level).toBe(3)
  })
})

describe('pauses', () => {
  const once = (from: number, ms: number) => {
    let over = false
    return (at: number) => {
      if (over || at < from) return 0
      over = true
      return ms
    }
  }

  it.each([40, 120, 400, 900, 3000, 10 * MINUTE])('does not mind one of %i ms', (ms) => {
    const governor = new PictureGovernor(PHONE, TOP)
    const { changes } = watch(governor, PHONE, MINUTE, { speed: 0.4, stall: once(20_000, ms) })
    expect(changes).toEqual([])
  })

  it('does not mind a pause every second, as a garbage collector makes', () => {
    let next = 1000
    const stall = (at: number) => {
      if (at < next) return 0
      next = at + 1000
      return 60
    }
    const { changes } = watch(new PictureGovernor(PHONE, TOP), PHONE, 5 * MINUTE, { speed: 0.4, stall })
    expect(changes).toEqual([])
  })

  it('does not judge by the frames while something loads', () => {
    const governor = new PictureGovernor(PHONE, TOP)
    const frames = [...Array(600).keys()].map((i) => i * 16.7)
    let now = 0
    for (const frame of frames) expect(governor.frame((now = frame))).toBe(false)
    for (let i = 0; i < 80; i++) {
      now += 50
      governor.pause(now)
      expect(governor.frame(now)).toBe(false)
    }
    for (let i = 0; i < 600; i++) expect(governor.frame((now += 16.7))).toBe(false)
  })
})

// From here it looks like too much to draw, so the picture gets coarser. That must not last.
describe('other work that passes', () => {
  /** Frames take 60 ms for a while, and again every so often. */
  const load = (from: number, ms: number, every = Infinity) => (at: number) => (at >= from && (at - from) % every < ms ? 60 : 0)

  it.each([1250, 1500, 2000, 3000, 5000])('costs a few seconds of a coarser picture, whenever %i ms of it begin', (ms) => {
    for (let from = 0; from <= 30_000; from += 500) {
      const { changes } = watch(new PictureGovernor(PHONE, START), PHONE, 2 * MINUTE, { speed: 0.4, stall: load(from, ms) })
      expect(coarser(START, changes, START, 2 * MINUTE)).toBeLessThan(10_000)
    }
  })

  it('does not add up over a day', () => {
    const stall = load(MINUTE, 1500, 5 * MINUTE)
    const { changes } = watch(new PictureGovernor(PHONE, START), PHONE, 180 * MINUTE, { speed: 0.4, stall })
    expect(coarser(TOP, changes, START, 180 * MINUTE)).toBeLessThan(0.1 * 180 * MINUTE)
  })

  it('is over as soon where the next level has been too much for long', () => {
    const { changes } = watch(new PictureGovernor(PHONE, 2), PHONE, 120 * MINUTE, { speed: 2.6, stall: load(100 * MINUTE, 1500) })
    const coarse = coarser(2, changes, 2, 120 * MINUTE)
    expect(coarse).toBeGreaterThan(0)
    expect(coarse).toBeLessThan(15_000)
  })

  it('is over as soon at the start of a visit, where the next level was too much last time', () => {
    const governor = new PictureGovernor([1], 0, MINUTE)
    governor.setLevels(PHONE, 3, 0)
    const { changes } = watch(governor, PHONE, 2 * MINUTE, { speed: 0.4, stall: load(2000, 1500) })
    const coarse = coarser(3, changes, 3, 2 * MINUTE)
    expect(coarse).toBeGreaterThan(0)
    expect(coarse).toBeLessThan(15_000)
    expect(changes.find(({ level }) => level > 3)!.at).toBeGreaterThanOrEqual(MINUTE)
  })

  it('does not keep a device from a lighter picture when that is what it needs', () => {
    // A lighter one was no help twenty times, and then the device gets hot.
    const other = load(0, 3000, 5 * MINUTE)
    const governor = new PictureGovernor(PHONE, TOP)
    const { changes } = watch(governor, PHONE, 110 * MINUTE, {
      speed: (at) => (at < 101 * MINUTE ? 0.4 : 2.6),
      stall: (at) => (at < 101 * MINUTE ? other(at) : 0)
    })
    expect(changes.filter(({ at }) => at < 100 * MINUTE).length).toBeGreaterThan(10)
    expect(changes.find(({ at }) => at > 101 * MINUTE)!.at).toBeLessThan(105 * MINUTE)
    expect(governor.level).toBe(2)
  })
})

describe('heat', () => {
  it('follows a device that slows down over minutes, without going back and forth', () => {
    const governor = new PictureGovernor(PHONE, START)
    // Twice as slow after ten minutes, and it stays that way.
    const speed = (at: number) => 1.2 * (1 + Math.min(1, at / (10 * MINUTE)))
    const { changes, frames } = watch(governor, PHONE, 40 * MINUTE, { speed })
    expect(rate(frames, MINUTE)).toBeGreaterThan(59)
    expect(governor.level).toBe(2)
    expect(changes.length).toBeLessThanOrEqual(20)
    // Hardly a second in forty minutes is spent below 50 frames a second.
    const late = frames.filter((frame, i) => i > 60 && frame - frames[i - 60] > 1200).length
    expect(late / frames.length).toBeLessThan(0.01)
  })

  it('comes back up when the device has cooled down', () => {
    const governor = new PictureGovernor(PHONE, 4)
    const speed = (at: number) => (at > 2 * MINUTE && at < 6 * MINUTE ? 2.2 : 1.2)
    watch(governor, PHONE, 20 * MINUTE, { speed })
    expect(governor.level).toBe(TOP)
  })
})

describe('the next visit', () => {
  it('leaves a level that was too much last time for a minute', () => {
    const { changes } = watch(new PictureGovernor(PHONE, 3, MINUTE), PHONE, 2 * MINUTE, { speed: 0.4 })
    expect(changes[0]).toMatchObject({ level: 4 })
    expect(changes[0].at).toBeGreaterThanOrEqual(MINUTE)
  })
})
