import { describe, expect, test } from 'vitest'
import { hear } from './commands'
import {
  Director,
  checkStage,
  clipSeatHeight,
  seatDepth,
  type Frame,
  type Stage,
  type StageEvent
} from './director'
import { delta, distance, free, heading, type Point } from './navigation'

const rect = (x: number, z: number, w: number, d: number): Point[] => [
  { x: x - w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z + d / 2 }
]

// A room with a table across the middle, a shelf on the back wall and a couch on the right.
const room: Stage = {
  floor: {
    bounds: [rect(0, -1, 8, 8)],
    objects: [rect(-0.4, -1.6, 2.6, 0.8), rect(2.6, -1, 0.9, 1.6)],
    circles: []
  },
  start: { x: 0, z: 0, yaw: 0 },
  things: [
    {
      id: 'shelf',
      label: 'Shelf',
      words: ['shelf', 'books'],
      at: [-1, 1.4, -4.8],
      line: 'My books live here.'
    },
    {
      id: 'window',
      label: 'Window',
      words: ['window'],
      at: [-3.9, 1.5, -1],
      stand: { x: -3.1, z: -0.6 },
      line: 'It looks out on the garden.'
    }
  ],
  seats: [
    { id: 'couch', label: 'Couch', words: ['couch', 'sofa'], x: 2.5, z: -1, yaw: -Math.PI / 2, height: 0.46 }
  ]
}
const visitor: Frame = { viewer: { x: 0, z: 1.8 }, look: Math.PI }

function on(stage = room, options: ConstructorParameters<typeof Director>[1] = {}) {
  const events: StageEvent[] = []
  const director = new Director(stage, {
    random: () => 0,
    onEvent: (event) => events.push(event),
    ...options
  })
  let frame = visitor
  return {
    director,
    events,
    see: (next: Partial<Frame>) => (frame = { ...frame, ...next }),
    ask(text: string) {
      const heard = hear(text, director.vocabulary('June'))
      director.order(heard.actions)
      return heard
    },
    /** Run until nothing is under way, or for a fixed time. */
    run(seconds = 30, until: () => boolean = () => !director.busy) {
      let t = 0
      for (; t < seconds; t += 1 / 60) {
        director.tick(1 / 60, frame)
        if (until()) break
      }
      return t
    },
    names: () => events.filter((event) => event.type !== 'done').map((event) => event.type)
  }
}

describe('walking to things', () => {
  test('goes around the table to the shelf, looks at it, then turns back to the visitor', () => {
    const { director, ask, run, events } = on()
    ask('Go to the shelf.')
    let clear = true
    run(30, () => {
      if (!free(director.position, room.floor)) clear = false
      return !director.busy
    })
    expect(clear).toBe(true)
    expect(distance(director.position, { x: -1, z: -4.8 })).toBeLessThan(1.8)
    expect(events.at(-1)).toEqual({ type: 'done', action: { do: 'go', to: 'shelf' } })
    run(3, () => false)
    expect(Math.abs(delta(director.yaw, heading(director.position, visitor.viewer)))).toBeLessThan(0.35)
  })

  test("stands on the scene's own mark when it has one", () => {
    const { director, ask, run } = on()
    ask('Go to the window')
    run()
    expect(distance(director.position, { x: -3.1, z: -0.6 })).toBeLessThan(0.02)
  })

  test('shows a thing: walks there, points, says its line, and lowers the arm', () => {
    const { director, ask, run, events } = on()
    ask('Show me the window')
    run(30, () => !!director.point)
    expect(director.point).toEqual([-3.9, 1.5, -1])
    expect(director.gaze).toEqual([-3.9, 1.5, -1])
    expect(events).toContainEqual({ type: 'say', line: 'It looks out on the garden.' })
    run()
    expect(director.point).toBeUndefined()
    expect(director.gaze).toBeUndefined()
  })

  test('a question about a thing is shown without a line, because the reply will speak', () => {
    const { ask, run, names } = on()
    const heard = ask('What is that window?')
    expect(heard.question).toBe('What is that window?')
    run()
    expect(names()).not.toContain('say')
  })

  test('a thing nobody can reach is still pointed out from here', () => {
    const walled: Stage = {
      ...room,
      things: [{ id: 'far', label: 'Tower', words: ['tower'], at: [0, 2, -30] }]
    }
    const { director, ask, run, names } = on(walled)
    ask('Show me the tower')
    run(10, () => !!director.point)
    expect(director.point).toEqual([0, 2, -30])
    run()
    expect(names()).toContain('say')
    ask('Go to the tower')
    run()
    expect(names()).toContain('refused')
    expect(director.status).toBe('No clear way')
  })
})

test('stands half open to the visitor while showing something, and looks back at them', () => {
  const { director, ask, run } = on()
  ask('Show me the window')
  run(30, () => !!director.point)
  const thing = heading(director.position, { x: -3.9, z: -1 })
  const face = heading(director.position, visitor.viewer)
  // Between the two, and near enough to the thing to hold a hand out to it.
  expect(Math.abs(delta(director.yaw, thing))).toBeLessThan(1)
  expect(Math.abs(delta(director.yaw, face))).toBeLessThan(Math.abs(delta(thing, face)))
  run(30, () => !director.gaze)
  expect(director.point).toBeDefined()
})

describe('orders in a row', () => {
  test('are carried out one after another', () => {
    const { director, ask, run, events } = on()
    ask('Go to the window, turn around, then take a bow.')
    run()
    expect(
      events.filter((event) => event.type === 'done').map((event) => event.type === 'done' && event.action.do)
    ).toEqual(['go', 'turn', 'perform'])
    expect(events).toContainEqual({ type: 'perform', move: 'bow' })
    expect(director.busy).toBe(false)
  })

  test('the rest are dropped when one cannot be done', () => {
    const { ask, run, names, director } = on({ ...room, seats: [] })
    director.order([{ do: 'sit' }, { do: 'perform', move: 'bow' }])
    run()
    expect(names()).toEqual(['refused'])
    ask('wave')
    expect(names()).toEqual(['refused', 'perform'])
  })

  test('a wave does not end a walk, and a dance does', () => {
    const { director, ask, run, names } = on()
    ask('Go to the window')
    run(1)
    ask('Wave at me')
    expect(names()).toEqual(['perform'])
    expect(director.moving).toBe(true)
    ask('Dance')
    run(0.2, () => false)
    expect(director.moving).toBe(false)
    expect(names()).toEqual(['perform', 'perform'])
    ask('Go to the window')
    expect(names()).toEqual(['perform', 'perform', 'still'])
  })
})

describe('a stop', () => {
  test('takes effect in the same call, wherever the walk had got to', () => {
    const { director, ask, run, names } = on()
    ask('Go to the shelf')
    run(1.2, () => false)
    expect(director.walker.speed).toBeGreaterThan(0.3)
    ask('Stop!')
    expect(director.walker.speed).toBe(0)
    expect(director.busy).toBe(false)
    expect(names()).toEqual(['still', 'hush'])
    const at = { ...director.position }
    run(2, () => false)
    expect(distance(at, director.position)).toBeLessThan(1e-6)
    expect(director.status).toBe('Staying here')
  })

  test('"stay" ends the walk and leaves the voice alone', () => {
    const { director, ask, run, names } = on()
    ask('Explore the room')
    run(1, () => false)
    ask('Stay there')
    expect(director.busy).toBe(false)
    expect(names()).toEqual([])
  })

  test('half way into a seat still ends on clear floor or on the seat', () => {
    for (const at of [0.2, 0.9, 2.2, 3.4, 3.9, 4.4, 5, 6]) {
      const { director, ask, run } = on()
      ask('Sit on the couch')
      run(at, () => false)
      ask('Stop')
      run(6, () => false)
      if (director.posture === 'stand') expect(free(director.position, room.floor)).toBe(true)
      else expect(director.posture).toBe('seated')
      ask('Go back to your place')
      run()
      expect(distance(director.position, room.start)).toBeLessThan(0.02)
    }
  })
})

describe('sitting', () => {
  test('walks round, backs up to the seat, sits, and gets up before walking on', () => {
    const { director, ask, run } = on()
    ask('Sit down, please.')
    run(30, () => director.posture === 'seated')
    const seat = room.seats[0]
    // The clip carries the hips back from the feet onto the middle of the seat.
    expect(delta(director.yaw, seat.yaw)).toBeCloseTo(0, 1)
    expect(director.position.x).toBeCloseTo(seat.x + Math.sin(seat.yaw) * seatDepth, 1)
    expect(director.position.z).toBeCloseTo(seat.z + Math.cos(seat.yaw) * seatDepth, 1)
    expect(director.lift).toBeCloseTo(seat.height - clipSeatHeight, 5)
    expect(director.status).toBe('Seated')
    const at = { ...director.position }
    run(3, () => false)
    expect(distance(at, director.position)).toBe(0)
    ask('Come here')
    run(1, () => false)
    expect(director.posture).toBe('rising')
    expect(distance(at, director.position)).toBe(0)
    run()
    expect(director.posture).toBe('stand')
    expect(director.lift).toBe(0)
    expect(distance(director.position, visitor.viewer)).toBeLessThan(1.3)
  })

  test('gestures and pointing leave the seat alone, and dancing does not', () => {
    const { director, ask, run, names } = on()
    ask('Sit on the sofa')
    run(30, () => director.posture === 'seated')
    ask('Wave')
    run(1, () => false)
    ask('Point at the window')
    run(1, () => false)
    expect(director.point).toBeDefined()
    expect(director.posture).toBe('seated')
    ask('Dance')
    run(20, () => names().filter((name) => name === 'perform').length === 2)
    expect(director.posture).toBe('stand')
  })

  test('says so when there is nowhere to sit', () => {
    const { ask, run, events } = on({ ...room, seats: [] })
    ask('Sit down')
    run()
    expect(events).toContainEqual({ type: 'refused', action: { do: 'sit' }, trouble: 'seat' })
  })
})

describe('around the visitor', () => {
  test('comes, comes closer, steps back and takes a side', () => {
    const { director, ask, run } = on()
    ask('Go to the window')
    run()
    ask('Come here')
    run()
    expect(distance(director.position, visitor.viewer)).toBeCloseTo(1.25, 1)
    ask('Come closer')
    run()
    expect(distance(director.position, visitor.viewer)).toBeCloseTo(0.98, 1)
    const travelled = director.walker.travelled
    ask('Step back')
    run()
    expect(distance(director.position, visitor.viewer)).toBeGreaterThan(1.7)
    expect(director.walker.travelled).toBeLessThan(travelled)
    ask('Stand on my left')
    run()
    expect(director.position.x).toBeLessThan(-1)
  })

  test('goes where the visitor points, or to the floor beside it, and asks when nothing is pointed at', () => {
    const { director, ask, run, see, events } = on()
    ask('Go over there')
    run()
    expect(events).toContainEqual({ type: 'refused', action: { do: 'there' }, trouble: 'aim' })
    see({ aim: { x: 1.4, z: -0.4 } })
    ask('Go over there')
    run()
    expect(distance(director.position, { x: 1.4, z: -0.4 })).toBeLessThan(0.02)
    see({ aim: { x: 2.1, z: -1 } })
    ask('Go over there')
    run()
    expect(free(director.position, room.floor)).toBe(true)
    expect(distance(director.position, { x: 2.1, z: -1 })).toBeLessThan(0.5)
  })

  test('follows a person who walks, without crowding them', () => {
    const { director, ask, run, see } = on(room, { solid: true })
    ask('Follow me')
    let near = Infinity
    for (let i = 0; i < 260; i++) {
      see({ viewer: { x: -2.6 * Math.min(1, i / 200), z: 1.8 - 1.4 * Math.min(1, i / 200) }, look: Math.PI })
      run(0.05, () => {
        near = Math.min(
          near,
          distance(director.position, { x: -2.6 * Math.min(1, i / 200), z: 1.8 - 1.4 * Math.min(1, i / 200) })
        )
        return false
      })
    }
    expect(near).toBeGreaterThan(0.8)
    expect(distance(director.position, { x: -2.6, z: 0.4 })).toBeLessThan(1.9)
    expect(director.walker.mode).toBe('Follow')
  })

  test('turns its back when asked and returns when spoken to', () => {
    const { director, ask, run, see } = on()
    ask('Turn around')
    run(3, () => false)
    expect(Math.abs(delta(director.yaw, Math.PI))).toBeLessThan(0.1)
    see({ talking: true })
    run(3, () => false)
    expect(Math.abs(delta(director.yaw, 0))).toBeLessThan(0.35)
  })

  test('lets a camera go round it, but turns to a person who does', () => {
    const viewer = { x: 1.8, z: 0 }
    const flat = on()
    flat.run(3, () => false)
    flat.see({ viewer, look: -Math.PI / 2 })
    flat.run(3, () => false)
    expect(Math.abs(delta(flat.director.yaw, 0))).toBeLessThan(0.05)
    // Speaking, moving off by hand or finishing an order brings it round.
    flat.see({ talking: true })
    flat.run(3, () => false)
    expect(Math.abs(delta(flat.director.yaw, Math.PI / 2))).toBeLessThan(0.35)

    const near = on(room, { solid: true })
    near.see({ viewer, look: -Math.PI / 2 })
    near.run(3, () => false)
    expect(Math.abs(delta(near.director.yaw, Math.PI / 2))).toBeLessThan(0.35)
  })

  test('a step to the side stays in the picture on a flat screen', () => {
    const { director, ask, run } = on()
    ask('Step to your left')
    const start = { ...director.position }
    run()
    expect(Math.abs(director.position.x - start.x)).toBeGreaterThan(0.4)
    expect(Math.abs(director.position.z - start.z)).toBeLessThan(0.05)
  })

  test('a guide starts talking on the way to a thing', () => {
    const { ask, run, names, director } = on()
    ask('Show me the window')
    run(0.2, () => false)
    expect(names()).toContain('say')
    expect(director.moving).toBe(true)
  })

  test('a spin goes all the way round and ends where it began', () => {
    const { director, ask, run } = on()
    ask('Give us a twirl')
    let turned = 0
    let last = director.yaw
    run(5, () => {
      turned += delta(last, director.yaw)
      last = director.yaw
      return !director.busy
    })
    expect(turned).toBeCloseTo(Math.PI * 2, 1)
    expect(director.yaw).toBeCloseTo(0, 5)
  })
})

test('exploring visits one thing after another and waits while the avatar speaks', () => {
  const { director, ask, run, see } = on()
  ask('Walk around')
  run(30, () => director.status === 'Looking at the shelf')
  see({ talking: true })
  run(12, () => false)
  expect(distance(director.position, { x: -1, z: -4.8 })).toBeLessThan(1.8)
  see({ talking: false })
  run(30, () => director.status === 'Looking at the window')
  expect(distance(director.position, { x: -3.1, z: -0.6 })).toBeLessThan(0.02)
})

test('pace has three steps and says which way it went', () => {
  const { director, ask } = on()
  const usual = director.walker.pace
  ask('Walk faster')
  expect(director.walker.pace).toBeGreaterThan(usual)
  ask('Walk faster')
  const top = director.walker.pace
  ask('Walk faster')
  expect(director.walker.pace).toBe(top)
  ask('Slow down')
  expect(director.walker.pace).toBe(usual)
  ask('Slow down')
  expect(director.walker.pace).toBeLessThan(usual)
  ask('Walk normally')
  expect(director.walker.pace).toBe(usual)
})

describe('so far and no further', () => {
  const field: Stage = {
    ...room,
    floor: { bounds: [rect(0, 0, 12, 12)], objects: [], circles: [] },
    things: [],
    seats: []
  }

  test.each<[string, Point]>([
    ['Take three steps back', { x: 0, z: -1.95 }],
    ['Take two steps to the left', { x: -1.3, z: 0 }],
    ['Take two steps to your left', { x: 1.3, z: 0 }],
    ['Move half a metre closer', { x: 0, z: 0.5 }],
    ['Walk one step forward', { x: 0, z: 0.65 }]
  ])('%s', (text, spot) => {
    for (const solid of [false, true]) {
      const { director, ask, run } = on(field, { solid })
      ask(text)
      run()
      expect(distance(director.position, spot)).toBeLessThan(0.02)
    }
  })

  test('goes as far as there is floor when that is less than was asked', () => {
    const { director, ask, run, names } = on()
    ask('Take ten steps back')
    run()
    // The table is a metre and a bit behind.
    expect(names()).toEqual(['refused'])
    expect(distance(director.position, room.start)).toBeLessThan(0.02)
    const wide = on(field)
    wide.ask('Take eight steps back')
    wide.run()
    expect(wide.director.position.z).toBeLessThan(-4)
    expect(free(wide.director.position, field.floor)).toBe(true)
  })

  test('never walks into the visitor', () => {
    for (const solid of [false, true]) {
      const { director, ask, run } = on(field, { solid })
      ask('Walk forward five metres')
      run()
      expect(distance(director.position, visitor.viewer)).toBeGreaterThan(0.86)
    }
  })

  test('makes room before it dances, and not before it waves', () => {
    const { director, ask, run, events } = on(field)
    ask('Come here')
    run()
    expect(distance(director.position, visitor.viewer)).toBeLessThan(1.3)
    ask('Wave')
    run(1, () => false)
    expect(distance(director.position, visitor.viewer)).toBeLessThan(1.3)
    ask('Dance')
    let far = 0
    run(10, () => {
      const dancing = events.some((event) => event.type === 'perform' && event.move === 'dance')
      if (dancing && !far) far = distance(director.position, visitor.viewer)
      return dancing
    })
    expect(far).toBeGreaterThan(2)
    expect(Math.abs(delta(director.yaw, heading(director.position, visitor.viewer)))).toBeLessThan(0.2)
  })
})

describe('steering by hand', () => {
  test('walks away from the visitor on up, to their right on right, and takes over from an order', () => {
    const { director, ask, run } = on()
    ask('Go to the shelf')
    run(0.5, () => false)
    const from = { ...director.position }
    for (let i = 0; i < 60; i++) {
      director.steer(1, 0, 1 / 60)
      run(1 / 60, () => false)
    }
    expect(director.position.x).toBeGreaterThan(from.x + 0.4)
    expect(director.current).toBeUndefined()
    director.steer(0, 0, 1 / 60)
    expect(director.steering).toBe(false)
    const rest = { ...director.position }
    run(1, () => false)
    expect(distance(rest, director.position)).toBe(0)
  })

  test('slides along a wall and never enters furniture', () => {
    const { director, run } = on()
    for (let i = 0; i < 1500; i++) {
      const angle = Math.floor(i / 150) * 0.7
      director.steer(Math.sin(angle), Math.cos(angle), 1 / 60)
      run(1 / 60, () => false)
      expect(free(director.position, room.floor)).toBe(true)
    }
    expect(director.walker.travelled).toBeGreaterThan(8)
  })

  test('gets up from a seat first', () => {
    const { director, ask, run } = on()
    ask('Sit down')
    run(30, () => director.posture === 'seated')
    for (let i = 0; i < 400; i++) {
      director.steer(-1, 0, 1 / 60)
      run(1 / 60, () => false)
    }
    expect(director.posture).toBe('stand')
    expect(director.position.x).toBeLessThan(1)
  })
})

test('without a floor it stands where it is and complains only when asked to move', () => {
  const { director, ask, run, names } = on({ ...room, floor: { bounds: [], objects: [], circles: [] } })
  run(2, () => false)
  expect(names()).toEqual([])
  ask('Come here')
  run(2)
  expect(names()).toEqual(['refused'])
  expect(distance(director.position, room.start)).toBe(0)
})

describe('starting and stopping a thing', () => {
  const use = { on: 'Open the window', off: 'Close the window', line: 'Let some air in.' }
  const airy: Stage = { ...room, things: [room.things[0], { ...room.things[1], use }] }

  test('walks there and puts a hand on it before anything changes', () => {
    const { director, ask, run, events } = on(airy)
    ask('Open the window')
    run(30, () => !!director.touch)
    expect(distance(director.position, { x: -3.1, z: -0.6 })).toBeLessThan(0.02)
    expect(director.touch).toEqual([-3.9, 1.5, -1])
    expect(director.using).toEqual([])
    expect(events).toContainEqual({ type: 'say', line: 'Let some air in.' })
    run()
    expect(director.using).toEqual(['window'])
    expect(director.touch).toBeUndefined()

    ask('Close it')
    expect(director.using).toEqual(['window'])
    ask('Turn it off')
    run()
    expect(director.using).toEqual([])
  })

  test('says so when there is nothing to change', () => {
    const { director, ask, run, events } = on(airy)
    ask('Close the window')
    run()
    expect(events).toContainEqual(expect.objectContaining({ type: 'refused', trouble: 'already' }))
    expect(distance(director.position, room.start)).toBe(0)
  })

  test('a stop on the way leaves it as it was, and a new scene starts with everything off', () => {
    const { director, ask, run } = on(airy)
    ask('Open the window')
    run(0.8, () => false)
    ask('Stop')
    run()
    expect(director.using).toEqual([])
    ask('Open the window')
    run()
    expect(director.using).toEqual(['window'])
    director.enter(airy)
    expect(director.using).toEqual([])
  })

  test('without on or off it does whichever it is not doing', () => {
    const { director, run } = on(airy)
    for (const after of [['window'], []]) {
      director.order({ do: 'use', what: 'window' })
      run()
      expect(director.using).toEqual(after)
    }
  })
})

describe('checkStage', () => {
  test('passes a room that works', () => expect(checkStage(room)).toEqual([]))
  test('names what is wrong with one that does not', () => {
    const broken: Stage = {
      ...room,
      start: { x: -0.4, z: -1.6, yaw: 0 },
      things: [
        { id: 'a', label: 'A', words: ['the lamp'], at: [0, 1, -4], stand: { x: -0.4, z: -1.6 } },
        { id: 'a', label: 'B', words: ['the lamp'], at: [0, 1, 20] }
      ],
      seats: [{ id: 'bar', label: 'Stool', words: [], x: 2.6, z: -1, yaw: Math.PI / 2, height: 0.75 }]
    }
    const said = checkStage(broken).join('\n')
    for (const part of [
      'the start is not',
      'used twice',
      'leave out its article',
      'names both',
      'place to stand for a',
      'cannot be reached',
      'has no words',
      '0.75 m high'
    ])
      expect(said).toContain(part)
  })
})
