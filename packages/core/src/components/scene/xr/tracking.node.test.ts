import { describe, expect, test, vi } from 'vitest'
import { Director, distance, emptyStage, type Frame, type Stage } from '@ci-avatar/engine/walk'
import { Hold } from './hold'
import { Tracking, blink } from './tracking'

const floor: Stage['floor'] = {
  bounds: [
    [
      { x: -4, z: -4 },
      { x: 4, z: -4 },
      { x: 4, z: 4 },
      { x: -4, z: 4 }
    ]
  ],
  objects: [],
  circles: []
}
const stage: Stage = {
  ...emptyStage,
  floor,
  start: { x: 0, z: -3, yaw: 0 },
  seats: [{ id: 'couch', label: 'Couch', words: ['couch'], x: 2.6, z: -3, yaw: 0, height: 0.45 }]
}
const frame: Frame = { viewer: { x: 0, z: 2 }, look: Math.PI }

/** A headset at 60 frames a second, whose tracking can be taken away. */
function headset() {
  const director = new Director(stage, { solid: true })
  const hold = new Hold(director)
  director.onEvent = (event) => hold.heard(event)
  const tracking = new Tracking({ lost: () => hold.pause(), found: () => hold.ready() })
  let now = 0
  return {
    director,
    hold,
    tracking,
    run(seconds: number, good = true) {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        now += 1000 / 60
        tracking.update(now, good)
        if (hold.moves()) director.tick(1 / 60, frame)
      }
    },
    /** No frames at all, as when the headset is taken off. */
    skip(ms: number) {
      now += ms
    }
  }
}

describe('losing and finding tracking', () => {
  test('a blink goes unnoticed, and the walk does not stop for it', () => {
    const { director, hold, tracking, run } = headset()
    director.order({ do: 'come' })
    run(1)
    const before = director.position
    run((blink - 60) / 1000, false)
    expect(tracking.lost).toBe(false)
    expect(distance(before, director.position)).toBeGreaterThan(0.4)
    run(3)
    expect(hold.waiting).toBe(false)
    expect(director.status).toBe('Arrived')
  })

  test('after a long loss the avatar stands where it was until it is told to carry on', () => {
    const { director, hold, tracking, run } = headset()
    director.order({ do: 'come' })
    run(1)
    run(1.5, false)
    expect(tracking.lost).toBe(true)
    const stopped = director.position
    run(5, false)
    expect(director.position).toEqual(stopped)
    run(10)
    expect(tracking.lost).toBe(false)
    expect(hold.waiting).toBe(true)
    expect(director.position).toEqual(stopped)
    hold.go()
    run(5)
    expect(director.status).toBe('Arrived')
    expect(distance(director.position, frame.viewer)).toBeLessThan(1.4)
  })

  test('following is asked about too, and goes on following', () => {
    const { director, hold, run } = headset()
    director.order({ do: 'follow' })
    run(0.8)
    run(2, false)
    run(1)
    expect(hold.waiting).toBe(true)
    hold.go()
    run(6)
    expect(director.walker.mode).toBe('Follow')
    expect(director.status).toBe('Beside you')
  })

  test('a new order is an answer, even the same one again', () => {
    for (const next of [{ do: 'come' }, { do: 'stop' }, { do: 'sit' }] as const) {
      const { director, hold, run } = headset()
      const first = { do: 'come' } as const
      director.order(first)
      run(1)
      run(2, false)
      run(1)
      expect(hold.waiting).toBe(true)
      director.order(next.do === 'come' ? first : next)
      run(0.1)
      expect(hold.waiting).toBe(false)
    }
  })

  test('an order given during the loss waits for a word too, so nothing ever starts with the picture', () => {
    const { director, hold, run } = headset()
    director.order({ do: 'follow' })
    run(0.5)
    run(1, false)
    director.order({ do: 'home' })
    run(1, false)
    const stopped = director.position
    run(3)
    expect(hold.waiting).toBe(true)
    expect(director.position).toEqual(stopped)
    hold.go()
    run(6)
    expect(director.status).toBe('Back at the start')
  })

  test('“keep going” is an answer too, and a stop long ago is not a question', () => {
    const { director, hold, run } = headset()
    director.order({ do: 'come' })
    run(1)
    run(2, false)
    run(1)
    expect(director.vocabulary().paused).toBe(true)
    director.order({ do: 'resume' })
    run(5)
    expect(director.status).toBe('Arrived')
    // The visitor's own stop can be taken back as well, but nothing asks about it after a loss.
    director.order({ do: 'home' })
    run(0.5)
    director.order({ do: 'stop' })
    run(2, false)
    run(1)
    expect(director.vocabulary().paused).toBe(true)
    expect(hold.waiting).toBe(false)
  })

  test('is still asked after a second loss', () => {
    const { director, hold, run } = headset()
    director.order({ do: 'follow' })
    run(0.5)
    run(2, false)
    run(1)
    run(2, false)
    expect(hold.waiting).toBe(false)
    run(1)
    expect(hold.waiting).toBe(true)
  })

  test('nothing under way leaves nothing to ask', () => {
    const { director, hold, run } = headset()
    run(1)
    run(3, false)
    run(1)
    expect(hold.waiting).toBe(false)
    director.order({ do: 'turn', side: 'around' })
    run(0.3)
    run(3, false)
    run(1)
    expect(hold.waiting).toBe(false)
  })

  test('a body on its way into a seat still lands on it, and has nothing left to finish', () => {
    const { director, hold, run } = headset()
    director.order({ do: 'sit' })
    for (let i = 0; i < 40 && director.posture !== 'sitting'; i++) run(0.25)
    expect(director.posture).toBe('sitting')
    run(4, false)
    expect(director.posture).toBe('seated')
    run(1)
    expect(hold.waiting).toBe(false)
    expect(director.posture).toBe('seated')
  })

  test('a body on its way out of one gets up, and then waits', () => {
    const { director, hold, run } = headset()
    director.order({ do: 'sit' })
    for (let i = 0; i < 60 && director.posture !== 'seated'; i++) run(0.25)
    director.order({ do: 'come' })
    run(0.5)
    expect(director.posture).toBe('rising')
    run(4, false)
    expect(director.posture).toBe('stand')
    const stopped = director.position
    run(2)
    expect(hold.waiting).toBe(true)
    expect(distance(director.position, stopped)).toBeLessThan(0.7)
    hold.go()
    run(6)
    expect(distance(director.position, frame.viewer)).toBeLessThan(1.4)
  })

  test('is found again while the body is still getting up, and waits all the same', () => {
    const { director, hold, run } = headset()
    director.order({ do: 'sit' })
    for (let i = 0; i < 60 && director.posture !== 'seated'; i++) run(0.25)
    director.order({ do: 'come' })
    run(0.1)
    run(0.85, false)
    expect(director.posture).toBe('rising')
    run(3)
    expect(director.posture).toBe('stand')
    expect(hold.waiting).toBe(true)
  })

  test('sleep counts even when no frame says so, and a stalled page does not', () => {
    const tell = { lost: vi.fn(), found: vi.fn() }
    const tracking = new Tracking(tell)
    tracking.update(0, true)
    tracking.update(1500, true)
    expect(tell.lost).not.toHaveBeenCalled()
    tracking.update(9000, true)
    expect(tell.lost).toHaveBeenCalledOnce()
    expect(tell.found).toHaveBeenCalledOnce()
    // Hidden once is enough to start counting, whenever the next frame comes.
    tracking.update(9100, false)
    tracking.update(9100 + blink, true)
    expect(tell.lost).toHaveBeenCalledTimes(2)
    expect(tracking.lost).toBe(false)
  })
})
