import { describe, expect, test } from 'vitest'
import { hear } from './commands'
import {
  Director,
  checkStage,
  clipSeatHeight,
  emptyStage,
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

  test('says what belongs in the picture, from the first step until nothing more is said about it', () => {
    const { director, ask, run, see } = on()
    expect(director.showing).toBeUndefined()
    ask('Show me the window')
    run(0.1, () => false)
    expect(director.showing).toEqual([-3.9, 1.5, -1])
    see({ talking: true })
    run()
    run(2, () => false)
    expect(director.showing).toEqual([-3.9, 1.5, -1])
    see({ talking: false })
    run(0.1, () => false)
    expect(director.showing).toBeUndefined()
    // Another order puts it out of mind at once, and a look has nothing said about it at all.
    ask('Show me the shelf')
    run(0.1, () => false)
    ask('Come here')
    expect(director.showing).toBeUndefined()
    ask('Point at the shelf')
    run(1, () => false)
    expect(director.showing).toEqual([-1, 1.4, -4.8])
    run()
    run(0.1, () => false)
    expect(director.showing).toBeUndefined()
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

  test.each([
    ['', room],
    [' in a room where nothing has a name', { ...room, things: [] }]
  ])('a look around ends after a few places when something comes after it%s', (_, stage) => {
    const { director, ask, run, events } = on(stage)
    ask('Walk around and then sit down')
    let gone = 0
    let last = director.position
    run(90, () => {
      gone += distance(last, director.position)
      last = director.position
      return director.posture === 'seated'
    })
    expect(events.map((event) => event.type === 'done' && event.action.do)).toEqual(['explore', 'sit'])
    expect(gone).toBeGreaterThan(3)
    // On its own it goes on.
    ask('Look around')
    run(90)
    expect(director.busy).toBe(true)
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
  test('brings the body down in the first half, and up again in the first half, as it is seen to move', () => {
    const { director, ask, run } = on()
    const half = () => director.progress >= 0.5
    ask('Sit down')
    run(30, () => director.posture === 'sitting' && half())
    expect(director.seating).toBeGreaterThan(0.9)
    run()
    expect(director.seating).toBe(1)
    const told = new Set<string>()
    ask('Stand up')
    run(30, half)
    expect(director.seating).toBeLessThan(0.1)
    run(30, () => {
      told.add(director.status)
      return !director.busy
    })
    expect([...told]).toEqual(['Standing up', 'Standing'])
    expect(director.seating).toBe(0)
  })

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

  test('never sits down on a person who has the seat already', () => {
    const { director, ask, run, see, events } = on(room, { solid: true })
    const viewer = { x: 2.45, z: -1 }
    see({ viewer, look: -Math.PI / 2 })
    ask('Sit down')
    run()
    expect(director.posture).toBe('stand')
    expect(events.at(-1)).toMatchObject({ type: 'refused', trouble: 'blocked' })
    // Nor when they take it while the avatar is on its way, or is turning round to sit down.
    for (const late of [
      () => distance(director.position, { x: 2.5, z: -1 }) < 1.4,
      () => director.walker.status === 'Sitting down'
    ]) {
      see({ viewer: visitor.viewer })
      ask('Sit down')
      run(30, late)
      see({ viewer })
      run()
      expect(director.posture).toBe('stand')
      expect(events.at(-1)).toMatchObject({ type: 'refused', trouble: 'blocked' })
    }
  })

  test('gets up past somebody who stands in front of the seat, not into them', () => {
    const { director, ask, run, see } = on(room, { solid: true })
    ask('Sit down')
    run()
    expect(director.posture).toBe('seated')
    const viewer = { x: 1.25, z: -1.1 }
    see({ viewer })
    const from = distance(director.position, viewer)
    ask('Stand up')
    let nearest = Infinity
    run(8, () => {
      nearest = Math.min(nearest, distance(director.position, viewer))
      return false
    })
    expect(director.posture).toBe('stand')
    expect(nearest).toBeGreaterThan(from - 0.01)
    expect(free(director.position, room.floor)).toBe(true)
  })

  test('gets up to go to another seat, and to stand before its own', () => {
    const stool = { ...room.seats[0], id: 'stool', words: ['stool'], x: -3, z: 1.6, yaw: Math.PI / 2 }
    const { director, ask, run, names } = on({ ...room, seats: [...room.seats, stool] })
    for (const [order, seat] of [
      ['Go to the stool', stool],
      ['Go to the couch', room.seats[0]]
    ] as const) {
      ask('Sit on the couch')
      run()
      ask(order)
      run()
      expect(names()).toEqual([])
      expect(director.posture).toBe('stand')
      expect(distance(director.position, seat)).toBeLessThan(0.9)
    }
  })

  test('says so when there is nowhere to sit', () => {
    const { ask, run, events } = on({ ...room, seats: [] })
    ask('Sit down')
    run()
    expect(events).toContainEqual({ type: 'refused', action: { do: 'sit' }, trouble: 'seat' })
  })

  test('gets up to point at what is behind the seat, where no arm goes', () => {
    const picture = { id: 'picture', label: 'Picture', words: ['picture'], at: [3.9, 1.4, -1] as const }
    const { director, ask, run } = on({ ...room, things: [...room.things, picture] })
    for (const [thing, posture] of [
      ['shelf', 'seated'],
      ['picture', 'stand']
    ]) {
      ask('Sit down')
      run()
      ask('Point at the ' + thing)
      run(30, () => !!director.point)
      const [x, , z] = director.point!
      expect(Math.abs(delta(director.yaw, heading(director.position, { x, z }))), thing).toBeLessThan(1.6)
      expect(director.posture, thing).toBe(posture)
    }
  })

  test.each([
    ['Point at me', true],
    ['Look at me', true],
    ['Point over there', true],
    ['Look over there', true],
    ['Point over there', false],
    ['Look over there', false]
  ])('turns round for what is behind it: "%s", and from a seat: %s', (words, seated) => {
    const behind = { x: 3.9, z: -1 }
    const { director, ask, run, see } = on()
    ask('Sit down')
    run()
    if (!seated) ask('Stand up')
    run()
    see(/me$/.test(words) ? { viewer: behind } : { aim: behind })
    ask(words)
    run()
    expect(director.posture).toBe('stand')
    expect(Math.abs(delta(director.yaw, heading(director.position, behind)))).toBeLessThan(1)
  })

  test.each([
    ['behind it', { x: 0.4, z: -3 }, 2],
    ['at its side', { x: -3, z: 0 }, 0.6]
  ])('turns to point at a spot %s, and back to the visitor', (_, aim, least) => {
    const { director, ask, run, see } = on()
    see({ aim })
    ask('Point over there')
    run()
    expect(Math.abs(director.yaw)).toBeGreaterThan(least)
    run(3, () => false)
    expect(Math.abs(director.yaw)).toBeLessThan(0.4)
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

  test('comes along when told how, and stays behind when told to stay', () => {
    const walks = (...said: string[]) => {
      const { director, ask, run, see } = on(room, { solid: true })
      for (const text of said) {
        ask(text)
        run(0.5, () => false)
      }
      const from = { ...director.position }
      see({ viewer: { x: -3, z: 2 } })
      run(8, () => false)
      return distance(director.position, from)
    }
    expect(walks("Follow me, but don't touch anything.")).toBeGreaterThan(1.5)
    expect(walks('Follow me.', "And don't leave me!")).toBeGreaterThan(1.5)
    expect(walks('Follow me. No, wait here.')).toBeLessThan(0.1)
    expect(walks('Follow me.', "Don't move!")).toBeLessThan(0.1)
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
    // The table is a metre and a bit behind.
    ask('Take ten steps back')
    run()
    expect(names()).toEqual([])
    expect(director.position.z).toBeLessThan(-0.7)
    expect(free(director.position, room.floor)).toBe(true)
    // With the table right behind there is no step left to take.
    ask('Take ten steps back')
    run()
    expect(names()).toEqual(['refused'])
    const wide = on(field)
    wide.ask('Take eight steps back')
    wide.run()
    expect(wide.director.position.z).toBeLessThan(-4)
    expect(free(wide.director.position, field.floor)).toBe(true)
  })

  test('goes aslant to one side when a counter leaves no floor straight across', () => {
    // Beside a counter that does not run quite square to the visitor's view.
    const counter: Stage = {
      ...field,
      floor: {
        ...field.floor,
        objects: [
          [
            { x: -3, z: -0.94 },
            { x: 3, z: 0.26 },
            { x: 3, z: -2 },
            { x: -3, z: -2 }
          ]
        ]
      }
    }
    for (const order of ['Go to my right', 'Take three steps to the right']) {
      const { director, ask, run, names } = on(counter)
      ask(order)
      run()
      expect({ order, names: names() }).toEqual({ order, names: [] })
      expect(director.position.x).toBeGreaterThan(0.7)
      expect(free(director.position, counter.floor)).toBe(true)
    }
  })

  test('never walks into the visitor, or through them to the floor behind', () => {
    for (const solid of [false, true]) {
      const { director, ask, run } = on(field, { solid })
      ask('Walk forward five metres')
      run()
      expect(distance(director.position, visitor.viewer)).toBeGreaterThan(0.86)
      expect(director.position.z).toBeGreaterThan(0.5)
      expect(director.position.z).toBeLessThan(visitor.viewer.z)
    }
  })

  test('steps back from somebody who has come too close, and never toward them', () => {
    const { director, ask, run, see, events } = on(field, { solid: true })
    see({ viewer: { x: 0, z: 0.6 } })
    // It is giving way already when it is asked.
    run(0.2, () => false)
    ask('Step back')
    let last = distance(director.position, { x: 0, z: 0.6 })
    let fastest = 0
    run(20, () => {
      const now = distance(director.position, { x: 0, z: 0.6 })
      expect(now).toBeGreaterThan(last - 1e-6)
      fastest = Math.max(fastest, (now - last) * 60)
      last = now
      return !director.busy
    })
    expect(last).toBeGreaterThan(1.3)
    expect(fastest).toBeLessThan(0.6)
    expect(events).toEqual([{ type: 'done', action: { do: 'back' } }])
  })

  test('gets out from between a wall and somebody close to it', () => {
    const viewer = { x: -2, z: 1.86 }
    const { director, ask, run, see, events } = on(room, { solid: true })
    see({ viewer, look: 0 })
    director.place({ x: -2, z: 2.66, yaw: Math.PI })
    ask('Go to the window')
    let nearest = Infinity
    run(20, () => {
      nearest = Math.min(nearest, distance(director.position, viewer))
      return !director.busy
    })
    expect(events.at(-1)).toEqual({ type: 'done', action: { do: 'go', to: 'window' } })
    expect(nearest).toBeGreaterThan(0.79)
  })

  test('says so when somebody has it in a corner, and goes when they make way', () => {
    const viewer = { x: 3.1, z: 2.1 }
    const { director, ask, run, see, names } = on(room, { solid: true })
    const corner = { x: 3.65, z: 2.65, yaw: -2.4 }
    see({ viewer, look: 0.8 })
    director.place(corner)
    ask('Go to the window')
    expect(run(10)).toBeLessThan(5)
    expect(names()).toEqual(['refused'])
    expect(distance(director.position, corner)).toBeLessThan(0.01)
    ask('Go to the window')
    run(1.5, () => false)
    see({ viewer: { x: 0, z: 0 } })
    run()
    expect(distance(director.position, { x: -3.1, z: -0.6 })).toBeLessThan(0.02)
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

describe('a gesture beside furniture', () => {
  /** Where it stands when the gesture begins, after something in the room has been asked for. */
  const place = (move: string, stage = room) => {
    const { director, ask, run, events } = on(stage)
    ask('Go to the shelf')
    run()
    const before = { ...director.position }
    ask(move)
    run(10, () => events.some((event) => event.type === 'perform'))
    return { director, before, after: { ...director.position } }
  }

  test('steps off from it first, so that the arms do not go through it, and faces the visitor again', () => {
    const { director, before, after } = place('Dance')
    expect(free(before, room.floor, 0.5)).toBe(false)
    expect(free(after, room.floor, 0.5)).toBe(true)
    expect(distance(before, after)).toBeLessThan(1.2)
    expect(Math.abs(delta(director.yaw, heading(after, visitor.viewer)))).toBeLessThan(0.5)
  })

  test('stays where it is for a bow, which needs no more than a walk does, and for a wave', () => {
    for (const move of ['Take a bow', 'Wave']) {
      const { before, after } = place(move)
      expect(distance(before, after), move).toBeLessThan(0.01)
    }
  })

  test('dances all the same where there is no more room', () => {
    // A passage: the shelf at its end, and 0.8 m from side to side.
    const passage: Stage = {
      ...room,
      floor: { bounds: [rect(0, -1, 0.8, 8)], objects: [], circles: [] },
      seats: []
    }
    const { before, after } = place('Dance', {
      ...passage,
      things: [{ ...room.things[0], at: [0, 1.4, -4.8] }]
    })
    expect(distance(before, after)).toBeLessThan(0.01)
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

  test('an order given meanwhile waits until the visitor lets go', () => {
    const { director, ask, run } = on()
    const steer = (right: number) =>
      run(6, () => {
        director.steer(right, 0, 1 / 60)
        expect(director.point).toBeUndefined()
        return false
      })
    ask('Go to the shelf')
    steer(1)
    ask('Point at the window')
    steer(-1)
    run(6, () => {
      director.steer(0, 0, 1 / 60)
      return !!director.point
    })
    expect(director.point).toEqual([-3.9, 1.5, -1])
  })

  test('stops in front of the camera of a flat screen, passes it by, and walks off again', () => {
    const { director, run } = on()
    const steer = (right: number, forward: number) => {
      let near = Infinity
      run(6, () => {
        director.steer(right, forward, 1 / 60)
        near = Math.min(near, distance(director.position, visitor.viewer))
        return false
      })
      return near
    }
    expect(steer(0, -1)).toBeGreaterThan(1.05)
    expect(director.position.x).toBeCloseTo(0, 1)
    expect(steer(0.7, -0.7)).toBeGreaterThan(1.05)
    expect(director.position.z).toBeGreaterThan(visitor.viewer.z)
    steer(0, 1)
    expect(director.position.z).toBeLessThan(-1)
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

  test('walks there and puts a hand on it before anything changes, and says its line as it starts', () => {
    const { director, ask, run, events } = on(airy)
    ask('Open the window')
    run(30, () => !!director.touch)
    expect(distance(director.position, { x: -3.1, z: -0.6 })).toBeLessThan(0.02)
    expect(director.touch).toEqual([-3.9, 1.5, -1])
    expect(director.using).toEqual([])
    expect(events.map(({ type }) => type)).not.toContain('say')
    run(30, () => !!director.using.length)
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

  test('is taken up again after a stop, unless the hand has done its work', () => {
    const { director, ask, run } = on(airy)
    ask('Open the window')
    run(0.8, () => false)
    ask('Stop')
    ask('Keep going')
    run(30, () => !!director.using.length)
    expect(director.using).toEqual(['window'])
    ask('Stop')
    expect(director.vocabulary().paused).toBe(false)
  })

  test.each(['Open', 'Show me'])('"%s the window, then come here" finishes the line first', (order) => {
    const { director, ask, run, see, events } = on(airy)
    ask(`${order} the window, then come here`)
    run(30, () => events.some(({ type }) => type === 'say'))
    see({ talking: true })
    run(9, () => false)
    expect(director.showing).toEqual([-3.9, 1.5, -1])
    see({ talking: false })
    run(0.1, () => false)
    expect(director.current).toEqual({ do: 'come' })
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

describe('a tour', () => {
  const lines = (events: StageEvent[]) =>
    events.flatMap((event) => (event.type === 'say' ? [event.line] : []))

  test('shows everything, nearest first, waits for the talk to end, and says when it is over', () => {
    const { director, ask, run, see, events } = on()
    director.place({ x: -2.6, z: 1, yaw: 0 })
    ask('Give me a tour')
    run(40, () => lines(events).length > 0)
    expect(lines(events)).toEqual(['It looks out on the garden.'])
    // The voice is still going, so there is no second line over the first.
    see({ talking: true })
    run(15, () => false)
    expect(lines(events)).toHaveLength(1)
    see({ talking: false })
    run(60, () => !director.busy)
    expect(lines(events)).toEqual(['It looks out on the garden.', 'My books live here.'])
    expect(events.filter(({ type }) => type === 'toured')).toHaveLength(1)
  })

  test('"what else is there?" shows one thing that has not been shown yet', () => {
    const { ask, run, events } = on()
    ask('Show me the shelf')
    run()
    ask('What else is there?')
    run()
    expect(lines(events)).toEqual(['My books live here.', 'It looks out on the garden.'])
    expect(events.filter(({ type }) => type === 'toured')).toHaveLength(1)
    // Asked again with nothing left, it says so and stays where it is.
    ask('What else is there?')
    expect(run()).toBeLessThan(1)
    expect(lines(events)).toHaveLength(2)
    expect(events.filter(({ type }) => type === 'toured')).toHaveLength(2)
    // A tour is a tour, whatever has been seen.
    ask('Give me a tour')
    run(60)
    expect(lines(events)).toHaveLength(4)
  })

  test('a new line does not wait for the end of the last one', () => {
    const { ask, run, events } = on()
    const hushed = () => events.filter(({ type }) => type === 'hush').length
    ask('Show me the shelf')
    expect(hushed()).toBe(1)
    ask('Give me a tour')
    run(1, () => false)
    ask('Next')
    expect(hushed()).toBe(3)
    // These say nothing, so a reply may go on over them.
    for (const text of ['Wave', 'Come here', 'Look at the window', 'Walk faster']) ask(text)
    expect(hushed()).toBe(3)
  })

  test('"next" leaves what is being shown and goes on with the round', () => {
    const { director, ask, run, events } = on()
    ask('Give me a tour')
    run(1, () => false)
    const [first] = lines(events)
    ask('Next')
    run(60)
    expect(lines(events)).toHaveLength(2)
    expect(lines(events)[1]).not.toBe(first)
    expect(events.filter(({ type }) => type === 'toured')).toHaveLength(1)
    // On the last one there is no next.
    ask('Give me a tour')
    run(40, () => lines(events).length > 3)
    ask('Next, please')
    expect(run()).toBeLessThan(1)
    expect(lines(events)).toHaveLength(4)
    expect(director.status).toBe('Tour finished')
  })

  test('waits for the answer to a question on the way', () => {
    const { director, ask, run, see, events } = on()
    ask('Give me a tour')
    run(30, () => !!director.point)
    director.listen()
    run(6, () => false)
    see({ talking: true })
    run(6, () => false)
    expect(lines(events)).toHaveLength(1)
    see({ talking: false })
    run(30, () => lines(events).length > 1)
    expect(lines(events)).toHaveLength(2)
  })

  test('goes on without an answer that never comes', () => {
    const { director, ask, run, events } = on()
    ask('Give me a tour')
    run(30, () => !!director.point)
    director.listen()
    run(30, () => lines(events).length > 1)
    expect(lines(events)).toHaveLength(2)
  })

  test('is taken up again where a stop or another order left it', () => {
    const { director, ask, run, events } = on()
    ask('Give me a tour')
    run(40, () => lines(events).length > 1)
    ask('Stop')
    run(1, () => false)
    expect(director.busy).toBe(false)
    expect(director.vocabulary().paused).toBe(true)
    ask('Look at the couch')
    run()
    ask('Keep going')
    run(60)
    // The second thing was cut short, so it is shown again. The first is not.
    const [first, second] = lines(events)
    expect(lines(events)).toEqual([first, second, second])
    expect(director.vocabulary().paused).toBe(false)
    expect(events.filter(({ type }) => type === 'toured')).toHaveLength(1)
  })

  test('waits with the rest of the round when it is told to be quiet', () => {
    const { director, ask, run, events } = on()
    ask('Give me a tour')
    run(40, () => lines(events).length > 0)
    ask('Be quiet')
    run(30, () => false)
    expect(lines(events)).toHaveLength(1)
    expect(director.busy).toBe(false)
    ask('Go on with the tour')
    run(60)
    expect(new Set(lines(events)).size).toBe(2)
    expect(events.filter(({ type }) => type === 'toured')).toHaveLength(1)
  })

  test('goes on as it was when it is told to while it does', () => {
    const { director, ask, run, events } = on()
    ask('Give me a tour')
    run(40, () => !!director.point)
    const { point } = director
    expect(ask('Keep going').question).toBe('')
    run(0.1, () => false)
    expect(director.point).toBe(point)
    run(60)
    expect(lines(events)).toHaveLength(2)
    expect(events.filter(({ type }) => type === 'refused')).toEqual([])
    // With the round over there is nothing to go on with.
    expect(ask('Keep going').question).toBe('Keep going')
  })
})

describe('the status line', () => {
  // A screen reader reads each of them out, so it says what is being done, and nothing on the way there.
  test.each([
    ['Go to the window, then sit down', ['Walking', 'At the window', 'Walking', 'Sitting down', 'Seated']],
    ['Show me the window', ['Walking', 'Showing the window', 'Ready']],
    ['Take a step back', ['Stepping back', 'Arrived']],
    ['Look at the shelf, then turn left', ['Looking at the shelf', 'Turning', 'Turned', 'Ready']],
    ['Go to the window and spin', ['Walking', 'At the window', 'Spinning', 'Ready']],
    ['Raise your hand, then wave', ['Hands up', 'Ready']]
  ])('%s', (order, said) => {
    const { director, ask, run } = on()
    const told: string[] = []
    ask(order)
    run(40, () => {
      if (told.at(-1) !== director.status) told.push(director.status)
      return !director.busy
    })
    expect(told).toEqual(said)
  })

  test('names a dance until it ends, which is long after its order is done', () => {
    const { director, ask, run, see } = on()
    ask('Point at the window. Dance!')
    run(20, () => director.status === 'Dancing')
    see({ gesturing: true })
    run(6, () => false)
    expect([director.busy, director.status]).toEqual([false, 'Dancing'])
    see({ gesturing: false })
    run(0.1, () => false)
    expect(director.status).toBe('Ready')
  })

  test('writes a name as it is written', () => {
    const [shelf, ...others] = room.things
    const { director, ask, run, events } = on({
      ...room,
      things: [{ ...shelf, label: 'IBM 1401', line: undefined }, ...others]
    })
    ask('Show me the shelf')
    run(20, () => !!director.point)
    expect(director.status).toBe('Showing the IBM 1401')
    expect(events).toContainEqual({ type: 'say', line: 'This is the IBM 1401.' })
  })
})

describe('carrying on', () => {
  test('a walk together outlasts an errand, and a second one that comes before the first is done', () => {
    const { director, ask, run, see } = on(room, { solid: true })
    ask('Follow me')
    see({ viewer: { x: 0, z: 2.6 } })
    run(3, () => false)
    ask('Look at the window')
    expect(director.walker.mode).toBe('Stay')
    run(1, () => false)
    ask('Raise your hand')
    expect(director.vocabulary().paused).toBe(true)
    run(8, () => director.walker.mode === 'Follow')
    expect(director.walker.mode).toBe('Follow')
    // It has kept going already.
    expect(director.vocabulary().paused).toBe(false)
  })

  test.each(['Raise your hand', 'Look at the window', 'Turn left', 'Wait for two seconds, then wave'])(
    'says no more of what is over: %s',
    (order) => {
      const { director, ask, run } = on()
      ask(order)
      run(1, () => false)
      expect(director.status).not.toBe('Ready')
      run()
      expect(director.status).toBe('Ready')
    }
  )

  test('and a stop ends it until it is asked for again', () => {
    const { director, ask, run } = on(room, { solid: true })
    ask('Follow me')
    run(1, () => false)
    ask('Stop')
    run(5, () => false)
    expect(director.walker.mode).toBe('Stay')
    ask('Keep going')
    run(1, () => false)
    expect(director.walker.mode).toBe('Follow')
  })

  test.each([
    'Go to my left',
    'Take three steps back',
    'Take two steps forward',
    'Get out of my way',
    'Touch the shelf'
  ])('after a stop, with %s', (order) => {
    const { director, ask, run, see } = on({ ...room, floor: { ...room.floor, objects: [] } })
    see({ viewer: { x: 0, z: 2.9 } })
    ask(order)
    run(0.5, () => false)
    ask('Stop')
    run(1, () => false)
    const { x, z } = director.position
    ask('Keep going')
    run()
    expect(distance(director.position, { x, z })).toBeGreaterThan(0.3)
  })

  test('goes on to the spot that was pointed at, wherever the hand has moved since', () => {
    const spot = { x: 1.6, z: 1.4 }
    const { director, ask, run, see } = on()
    see({ aim: spot })
    ask('Go over there')
    run(0.6, () => false)
    ask('Stop')
    see({ aim: { x: -2, z: 1 } })
    run(1, () => false)
    ask('Keep going')
    run()
    expect(distance(director.position, spot)).toBeLessThan(0.02)
    // Nor does it follow the hand while something else comes first.
    see({ aim: spot })
    ask('Take two steps back, then go over there')
    run(0.3, () => false)
    see({ aim: { x: -2, z: 1 } })
    run()
    expect(distance(director.position, spot)).toBeLessThan(0.02)
  })

  test('has to be named once the talk has moved on, and is forgotten after a while', () => {
    const { director, ask, run } = on()
    ask('Go to the shelf')
    run(1, () => false)
    ask('Stop')
    director.listen()
    expect(ask('Go on').question).toBe('Go on')
    expect(director.busy).toBe(false)
    ask('Keep walking')
    expect(director.current).toEqual({ do: 'go', to: 'shelf' })
    ask('Stop')
    expect(director.vocabulary().paused).toBe(true)
    run(310, () => false)
    expect(director.vocabulary().paused).toBe(false)
  })

  test('"it" is what was shown until the visitor asks about something else', () => {
    const { director, ask, run, events } = on()
    ask('Show me the window')
    run()
    expect(director.vocabulary()).toMatchObject({ it: 'window', moved: false })
    director.listen()
    expect(director.vocabulary()).toMatchObject({ it: 'window', moved: true })
    ask('Sit on the couch')
    run()
    expect(director.vocabulary()).toMatchObject({ it: 'couch', moved: false })
    expect(events.filter(({ type }) => type === 'refused')).toEqual([])
  })

  test.each(['Go to the couch', 'Walk around the couch', 'Take two steps toward the couch'])(
    '"it" is a seat as well: %s',
    (order) => {
      const { director, ask, run } = on()
      ask(order)
      run()
      ask('Sit on it')
      run()
      expect(director.posture).toBe('seated')
    }
  )

  test('"it" is forgotten too', () => {
    const { director, ask, run } = on()
    ask('Look at the window')
    run(60, () => false)
    expect(director.vocabulary().it).toBe('window')
    run(60, () => false)
    expect(director.vocabulary().it).toBeUndefined()
  })
})

describe('around the visitor and around the furniture', () => {
  // An open floor with one table on it.
  const hall: Stage = {
    ...room,
    floor: { bounds: [rect(0, -1, 9, 9)], objects: [rect(0, -2.2, 1.4, 0.8)], circles: [] },
    things: [
      { id: 'table', label: 'Table', words: ['table'], at: [0, 0.75, -2.2] },
      { id: 'window', label: 'Window', words: ['window'], at: [-4.4, 1.5, -1] }
    ]
  }
  /** Where the avatar has been, for the whole of an order. */
  const trail = (scene: ReturnType<typeof on>, seconds = 60) => {
    const points: Point[] = []
    scene.run(seconds, () => {
      points.push({ ...scene.director.position })
      return !scene.director.busy
    })
    return points
  }
  /** Radians swept around a point: a full turn is one lap. */
  const swept = (points: Point[], centre: Point) =>
    points.reduce(
      (sum, point, i) => sum + (i ? delta(heading(centre, points[i - 1]), heading(centre, point)) : 0),
      0
    )

  test('stands on another side of a thing when a person has taken the usual one', () => {
    const stand = { x: 0, z: -1.2 }
    const taken: Stage = { ...hall, things: [{ ...hall.things[0], stand }] }
    for (const solid of [false, true]) {
      const scene = on(taken, { solid })
      scene.director.place({ x: 2.4, z: 0.6, yaw: 0 })
      scene.see({ viewer: { x: 0.1, z: -1.1 } })
      scene.ask('Go to the table')
      scene.run()
      expect(scene.events.filter(({ type }) => type === 'refused')).toEqual([])
      expect(distance(scene.director.position, stand) < 0.1).toBe(!solid)
      if (solid) expect(distance(scene.director.position, { x: 0.1, z: -1.1 })).toBeGreaterThan(0.87)
    }
  })

  test('stands in front of the visitor, facing them', () => {
    const scene = on(hall, { solid: true })
    scene.see({ viewer: { x: 1, z: 1.4 }, look: Math.PI / 2 })
    scene.ask('Stand in front of me')
    scene.run()
    const { position } = scene.director
    expect(distance(position, { x: 1, z: 1.4 })).toBeGreaterThan(1.1)
    expect(distance(position, { x: 1, z: 1.4 })).toBeLessThan(1.75)
    expect(Math.abs(delta(Math.PI / 2, heading({ x: 1, z: 1.4 }, position)))).toBeLessThan(0.35)
    scene.run(3, () => false)
    expect(Math.abs(delta(scene.director.yaw, heading(position, { x: 1, z: 1.4 })))).toBeLessThan(0.35)
  })

  test("steps out of the visitor's way, to the side it is on already", () => {
    for (const x of [-0.2, 0.2]) {
      const scene = on(hall, { solid: true })
      scene.director.place({ x, z: 0, yaw: 0 })
      scene.ask('Get out of the way')
      scene.run()
      expect(Math.sign(scene.director.position.x)).toBe(Math.sign(x))
      expect(Math.abs(scene.director.position.x)).toBeGreaterThan(0.75)
    }
  })

  test.each<[string, Point[][], Point | undefined]>([
    ['on the other side, when a shelf stands close by on this one', [rect(1.5, 0, 1, 6)], { x: -1.25, z: 0 }],
    [
      'further off, when there is something on either side',
      [rect(1.1, 0, 1, 0.6), rect(-1.1, 0, 1, 0.6)],
      { x: 0.7, z: -1.13 }
    ],
    ['nowhere in a passage too narrow for two', [rect(1.3, 0, 1, 6), rect(-1.3, 0, 1, 6)], undefined]
  ])('makes way for the visitor %s', (_, objects, spot) => {
    const scene = on({ ...hall, floor: { ...hall.floor, objects } }, { solid: true })
    const from = { x: 0.05, z: 0, yaw: 0 }
    scene.director.place(from)
    scene.see({ viewer: { x: 0, z: 2.6 } })
    scene.ask('Get out of my way')
    scene.run()
    expect(scene.names()).toEqual(spot ? [] : ['refused'])
    expect(distance(scene.director.position, spot ?? from)).toBeLessThan(0.02)
  })

  test('walks all the way round a table and ends where it began', () => {
    const scene = on(hall)
    scene.ask('Walk around the table')
    const points = trail(scene)
    expect(Math.abs(swept(points, { x: 0, z: -2.2 }))).toBeGreaterThan(Math.PI * 1.9)
    expect(points.every((point) => free(point, hall.floor))).toBe(true)
    expect(Math.max(...points.map((point) => distance(point, { x: 0, z: -2.2 })))).toBeLessThan(2.6)
    expect(scene.events.at(-1)).toMatchObject({ type: 'done' })
  })

  test('goes as far round as there is floor, to both sides, and comes back', () => {
    // A wall from the back of the table to the back of the room.
    const objects = [...hall.floor.objects, rect(0, -4, 0.2, 2.8)]
    const scene = on({ ...hall, floor: { ...hall.floor, objects } })
    scene.ask('Walk around the table')
    const points = trail(scene)
    const table = { x: 0, z: -2.2 }
    const round = points.map((point) => delta(heading(table, points[0]), heading(table, point)))
    expect(Math.min(...round)).toBeLessThan(-2)
    expect(Math.max(...round)).toBeGreaterThan(2)
    expect(Math.abs(round.at(-1)!)).toBeLessThan(0.1)
    expect(points.every((point) => free(point, { ...hall.floor, objects }))).toBe(true)
    expect(scene.events.at(-1)).toMatchObject({ type: 'done' })
  })

  test.each([
    ['something stands on', [rect(0, -0.6, 0.2, 2.4)]],
    ['there is no way to', [rect(-0.45, -1.4, 0.1, 0.8), rect(0.45, -1.4, 0.1, 0.8), rect(0, -1, 1, 0.1)]]
  ])('goes round from another side when %s its own', (_, things) => {
    const objects = [...hall.floor.objects, ...things]
    const scene = on({ ...hall, floor: { ...hall.floor, objects } })
    scene.director.place({ x: 0, z: 1.4, yaw: 0 })
    scene.ask('Walk around the table')
    const points = trail(scene)
    expect(scene.events.at(-1)).toMatchObject({ type: 'done' })
    expect(Math.min(...points.map(({ z }) => z))).toBeLessThan(-2.8)
    for (const side of [1, -1]) expect(Math.max(...points.map(({ x }) => x * side))).toBeGreaterThan(1)
  })

  test.each([
    ['round a thing on the wall', 'Walk around the window', hall],
    [
      'to walk all of a circle',
      'Walk in a circle',
      { ...hall, floor: { ...room.floor, bounds: [rect(0.7, 0, 2, 9)], objects: [] } }
    ]
  ])('says so when there is no way %s', (_, order, stage) => {
    const scene = on(stage)
    scene.ask(order)
    const points = trail(scene)
    expect(scene.events).toContainEqual(expect.objectContaining({ type: 'refused', trouble: 'route' }))
    expect(distance(points[0], points.at(-1)!)).toBe(0)
  })

  test.each([
    ['beside itself', hall],
    [
      'ahead, where there is no room for one to the side',
      { ...hall, floor: { ...room.floor, bounds: [rect(0, 0, 2.4, 9)], objects: [] } }
    ]
  ])('walks in a circle %s', (_, stage) => {
    const scene = on(stage)
    scene.ask('Walk in a circle')
    const points = trail(scene)
    const length = points.reduce((sum, point, i) => sum + (i ? distance(points[i - 1], point) : 0), 0)
    expect(length).toBeGreaterThan(4)
    expect(length).toBeLessThan(5.5)
    expect(distance(points[0], points.at(-1)!)).toBeLessThan(0.1)
  })

  test('goes round a person without crowding them', () => {
    const scene = on(hall, { solid: true })
    scene.ask('Walk around me')
    const points = trail(scene)
    expect(Math.abs(swept(points, visitor.viewer))).toBeGreaterThan(Math.PI * 1.9)
    expect(Math.min(...points.map((point) => distance(point, visitor.viewer)))).toBeGreaterThan(0.9)
  })

  test('takes only so many steps toward a thing', () => {
    const scene = on(hall)
    scene.ask('Take two steps toward the window')
    const points = trail(scene)
    expect(distance(points[0], points.at(-1)!)).toBeCloseTo(1.3, 1)
    expect(scene.director.position.x).toBeLessThan(-0.9)
  })
})

describe('small things to ask for', () => {
  test('looks some way for a moment without moving its feet', () => {
    const { director, ask, run, see, events } = on()
    ask('Look up')
    run(1, () => false)
    expect(director.gaze![1]).toBeGreaterThan(3)
    ask('Look to your left')
    run(1, () => false)
    // Facing +Z, its own left is +X.
    expect(director.gaze![0]).toBeGreaterThan(1)
    run()
    expect(director.gaze).toBeUndefined()
    expect(distance(director.position, room.start)).toBe(0)

    ask('Look over there')
    run()
    expect(events).toContainEqual(expect.objectContaining({ type: 'refused', trouble: 'aim' }))
    see({ aim: { x: -2, z: 1 } })
    ask('Look over there')
    run(1, () => false)
    expect(director.gaze).toEqual([-2, 0, 1])
    expect(director.yaw).toBe(0)
  })

  test('lays a hand on a thing without starting it', () => {
    const use = { on: 'Open the window', off: 'Close the window', line: 'Let some air in.' }
    const { director, ask, run, names } = on({ ...room, things: [{ ...room.things[1], use }] })
    ask('Touch the window')
    run(30, () => !!director.touch)
    expect(director.touch).toEqual([-3.9, 1.5, -1])
    run()
    expect(director.touch).toBeUndefined()
    expect(director.using).toEqual([])
    expect(names()).toEqual([])
  })

  test('smiles without breaking its stride', () => {
    const { director, ask, run, events } = on()
    ask('Go to the shelf')
    run(1, () => false)
    ask('Smile')
    expect(events).toContainEqual({ type: 'feel', feeling: 'happy' })
    expect(director.moving).toBe(true)
  })

  test('an order that is done already does not cost the next one', () => {
    const use = { on: 'Open the window', off: 'Close the window', line: 'Let some air in.' }
    const { ask, run, names, events } = on({ ...room, things: [{ ...room.things[1], use }] })
    ask('Close the window and give me a wave')
    run()
    expect(names()).toEqual(['refused', 'perform'])
    expect(events).toContainEqual({ type: 'perform', move: 'wave' })
  })
})

describe('where to be', () => {
  // Seen from the visitor, who stands at +Z and looks toward -Z, a thing's far side has the smaller z.
  const open: Stage = {
    ...room,
    floor: { bounds: [rect(0, -1, 9, 9)], objects: [], circles: [{ x: -1, z: -2, radius: 0.4 }] },
    things: [
      { id: 'globe', label: 'Globe', words: ['globe'], at: [-1, 1, -2] },
      { id: 'lamp', label: 'Lamp', words: ['lamp'], at: [2.4, 1.2, -2] }
    ],
    seats: [
      { id: 'stool', label: 'Stool', words: ['stool'], x: -2.6, z: -2, yaw: Math.PI / 2, height: 0.46 },
      { id: 'couch', label: 'Couch', words: ['couch'], x: 3.4, z: -1, yaw: -Math.PI / 2, height: 0.46 }
    ]
  }

  test('goes behind a person, and says so when there is only a camera', () => {
    const { director, ask, run, see } = on(open, { solid: true })
    see({ viewer: { x: 0, z: 1 }, look: Math.PI })
    ask('Stand behind me')
    run()
    expect(director.position.z).toBeGreaterThan(1.9)
    expect(distance(director.position, { x: 0, z: 1 })).toBeLessThan(1.7)

    const flat = on(open)
    flat.ask('Stand behind me')
    flat.run()
    expect(flat.events).toContainEqual(expect.objectContaining({ type: 'refused', trouble: 'route' }))
  })

  test('goes to the far side of a thing, and faces the visitor over it', () => {
    const { director, ask, run } = on(open)
    ask('Go behind the globe')
    run()
    expect(director.position.z).toBeLessThan(-2.4)
    expect(Math.abs(delta(director.yaw, heading(director.position, visitor.viewer)))).toBeLessThan(0.15)
    expect(director.vocabulary().it).toBe('globe')
  })

  test('stands between two things', () => {
    const { director, ask, run } = on(open)
    ask('Stand between the globe and the lamp')
    run()
    expect(distance(director.position, { x: 0.7, z: -2 })).toBeLessThan(0.3)
  })

  test('strolls to both sides and ends where it began', () => {
    const { director, ask, run } = on(open)
    ask('Walk up and down')
    let [left, right] = [0, 0]
    run(40, () => {
      left = Math.min(left, director.position.x)
      right = Math.max(right, director.position.x)
      return !director.busy
    })
    expect(left).toBeLessThan(-1.2)
    expect(right).toBeGreaterThan(1.2)
    expect(distance(director.position, room.start)).toBeLessThan(0.1)
  })

  test('sits on the seat nearest to a thing', () => {
    const { director, ask, run } = on(open)
    ask('Sit by the lamp')
    run()
    expect(director.posture).toBe('seated')
    expect(director.vocabulary().it).toBe('couch')
  })

  test.each([
    ['stool', { x: 0.6, z: 1.6 }],
    ['couch', { x: -0.6, z: 1.6 }]
  ])('sits on the seat across from the visitor, near or far, and stays there: the %s', (id, viewer) => {
    const { director, ask, run, see } = on(open, { solid: true })
    see({ viewer, look: heading(viewer, open.seats.find((seat) => seat.id === id)!) })
    ask('Sit across from me')
    run()
    run(5, () => false)
    expect(director.posture).toBe('seated')
    expect(director.vocabulary().it).toBe(id)
  })

  test.each([
    ['behind the visitor', { x: 1.6, z: 2.2, yaw: Math.PI }],
    ['turned away from them', { x: 0.2, z: -1.6, yaw: Math.PI }],
    ['where they stand', { x: 0, z: 0.6, yaw: 0 }]
  ])('takes "the chair opposite me" to be none that is %s', (_, first) => {
    const chair = { label: 'Chair', words: ['chair'], height: 0.46 }
    const seats = [
      { ...chair, id: 'chair', ...first },
      { ...chair, id: 'chair-2', x: 0.7, z: -2.6, yaw: 0 },
      { ...open.seats[0], x: 0, z: -2.6, yaw: 0 }
    ]
    const { director, ask, run, see } = on({ ...open, seats }, { solid: true })
    see({ viewer: { x: 0, z: 1 }, look: Math.PI })
    ask('Sit on the chair opposite me')
    run()
    expect(director.posture).toBe('seated')
    expect(director.vocabulary().it).toBe('chair-2')
  })

  test('turns as far as it is told, the long way round as well', () => {
    const { director, ask, run } = on(open)
    ask('Turn 90 degrees to the left')
    run(4, () => false)
    expect(director.yaw).toBeCloseTo(Math.PI / 2, 0)
    ask('Turn 270 degrees to the left')
    let turned = 0
    let last = director.yaw
    run(6, () => {
      turned += delta(last, director.yaw)
      last = director.yaw
      return false
    })
    expect(Math.abs(delta(director.yaw, Math.PI * 2))).toBeLessThan(0.15)
    expect(turned).toBeGreaterThan(4.2)
  })
})

describe('how it is done', () => {
  const fastest = (scene: ReturnType<typeof on>) => {
    let top = 0
    scene.run(30, () => {
      top = Math.max(top, scene.director.walker.speed)
      return !scene.director.busy
    })
    return top
  }

  test('one walk is quick or slow, and the next is as usual', () => {
    const scene = on()
    scene.ask('Run to the shelf')
    expect(fastest(scene)).toBeGreaterThan(1.3)
    scene.ask('Go back')
    const usual = fastest(scene)
    expect(usual).toBeGreaterThan(0.95)
    expect(usual).toBeLessThan(1.1)
    scene.ask('Tiptoe to the window')
    expect(fastest(scene)).toBeLessThan(0.8)
    scene.ask('Go back')
    expect(fastest(scene)).toBeCloseTo(usual, 1)
  })

  test('a pace that was asked for stays', () => {
    const scene = on()
    scene.ask('Go to the shelf slowly')
    scene.run(1, () => false)
    scene.ask('Walk faster')
    scene.run()
    scene.ask('Go back')
    expect(fastest(scene)).toBeGreaterThan(1)
  })

  test('gestures take turns, each waiting for the last to end', () => {
    const { ask, run, see, events, director } = on()
    ask('Wave, then clap')
    const moves = () => events.flatMap((event) => (event.type === 'perform' ? [event.move] : []))
    see({ gesturing: false })
    run(0.5, () => false)
    see({ gesturing: true })
    run(3, () => false)
    expect(moves()).toEqual(['wave'])
    see({ gesturing: false })
    run(1, () => false)
    expect(moves()).toEqual(['wave', 'clap'])
    run()
    expect(director.busy).toBe(false)
  })

  test('waits before the next order for as long as it was told', () => {
    const { director, ask, run } = on()
    ask('Wait five seconds, then go to the shelf')
    expect(run(20, () => director.moving)).toBeCloseTo(5, 0)
  })

  test('surprises with something else each time', () => {
    const { ask, events } = on()
    for (let i = 0; i < 6; i++) ask('Surprise me')
    const moves = events.flatMap((event) => (event.type === 'perform' ? [event.move] : []))
    for (const [i, move] of moves.entries()) expect(move).not.toBe(moves[i - 1])
  })

  test('says it can carry nothing, and points instead', () => {
    const { director, ask, run, events } = on()
    ask('Bring me the books')
    run(3, () => !!director.point)
    expect(events).toContainEqual(expect.objectContaining({ type: 'refused', trouble: 'carry' }))
    expect(director.point).toEqual([-1, 1.4, -4.8])
  })

  test('points at the visitor', () => {
    const { director, ask, run } = on()
    ask('Point at me')
    run(4, () => !!director.point)
    expect(director.point![0]).toBeCloseTo(0)
    expect(director.point![2]).toBeCloseTo(1.8)
  })
})

describe('hands', () => {
  test('goes up and comes down again', () => {
    const { director, ask, run } = on()
    ask('Raise your left hand')
    run(1, () => false)
    expect(director.palm).toEqual({ way: 'up', hand: 'left' })
    run()
    expect(director.palm).toBeUndefined()
  })

  test('stay up in a seat', () => {
    const { director, ask, run } = on()
    ask('Sit down')
    run()
    ask('Put your hands up')
    run(1, () => false)
    expect(director.palm?.hand).toBe('both')
    expect(director.posture).toBe('seated')
  })

  test('meets nobody on a flat screen, and goes through with it', () => {
    const { director, ask, run, events } = on()
    ask('High five!')
    const seconds = run()
    expect(events.filter((event) => event.type === 'met')).toEqual([{ type: 'met', way: 'five' }])
    expect(seconds).toBeLessThan(4)
    expect(director.palm).toBeUndefined()
  })

  test('steps up to a person and waits for their hand', () => {
    const { director, ask, run, see, events } = on(room, { solid: true })
    see({ viewer: { x: 0, z: 2.4 }, hands: true })
    ask('Shake my hand')
    run(6, () => !!director.palm)
    expect(distance(director.position, { x: 0, z: 2.4 })).toBeLessThan(1.15)
    run(3, () => false)
    expect(director.palm).toEqual({ way: 'shake', hand: 'right' })
    expect(events.some((event) => event.type === 'met')).toBe(false)
    see({ met: true })
    run(0.2, () => false)
    expect(events).toContainEqual({ type: 'met', way: 'shake' })
    expect(director.palm?.beat).toBeGreaterThan(0)
    see({ met: false })
    run()
    expect(director.palm).toBeUndefined()
  })

  test('takes its hand back when nobody wants it', () => {
    const { director, ask, run, see, events } = on(room, { solid: true })
    see({ viewer: { x: 0, z: 1 }, hands: true })
    ask('High five')
    const seconds = run(20)
    expect(seconds).toBeGreaterThan(6)
    expect(seconds).toBeLessThan(11)
    expect(events.some((event) => event.type === 'met')).toBe(false)
    expect(director.palm).toBeUndefined()
  })

  test('a stop takes it back at once', () => {
    const { director, ask, run } = on()
    ask('Put your hands up')
    run(1, () => false)
    ask('Stop')
    expect(director.palm).toBeUndefined()
  })
})

describe('what was meant', () => {
  test('"no, the other one" is about the order before it', () => {
    const { director, ask, run } = on()
    ask('Go to the shelf')
    run(1, () => false)
    ask('No, the window')
    expect(director.current).toEqual({ do: 'go', to: 'window' })
    ask('Go left')
    ask('No, the other way')
    expect(director.current).toMatchObject({ do: 'side', side: 'right' })
    // Half a minute later it is only a remark.
    run(30, () => false)
    expect(ask('No, the shelf').actions).toEqual([])
  })

  test('"and the window?" is about the last thing it was asked for, though it has sat down since', () => {
    const { ask, run } = on()
    ask('Show me the shelf')
    run()
    for (const [order, what] of [
      ['Sit down', 'window'],
      ['Turn left', 'shelf']
    ]) {
      ask(order)
      run()
      expect(ask(`And the ${what}?`).actions, order).toEqual([{ do: 'show', what }])
      run()
    }
    ask('Sit down')
    run(30, () => false)
    expect(ask('And the window?').actions).toEqual([])
  })

  test('the other side of a small turn is as far from the visitor, and not its back', () => {
    const { director, ask, run } = on()
    const from = director.yaw
    ask('Turn a bit to the right')
    run(3, () => false)
    expect(delta(from, director.yaw)).toBeCloseTo(-Math.PI / 4, 0)
    ask('No, left')
    run(3, () => false)
    expect(delta(from, director.yaw)).toBeCloseTo(Math.PI / 4, 0)
  })

  test('"no, the other one" is the other of two seats, whichever it took', () => {
    const chair = { id: 'chair', label: 'Chair', words: ['chair'], x: -2.6, z: 1, yaw: 0, height: 0.46 }
    const { director, ask, run } = on({ ...room, seats: [...room.seats, chair] })
    ask('Sit down')
    run()
    const [first, other] = director.seat?.id === 'couch' ? ['couch', 'chair'] : ['chair', 'couch']
    expect(director.seat?.id).toBe(first)
    ask('No, the other one')
    run()
    expect(director.seat?.id).toBe(other)
  })

  test('"turn it off" is about what can be turned off, from any chair', () => {
    const use = { on: 'Open the window', off: 'Close the window', line: 'Let some air in.' }
    const { director, ask, run } = on({ ...room, things: [room.things[0], { ...room.things[1], use }] })
    ask('Go to the window, turn it on, then sit down')
    run()
    expect(director.vocabulary()).toMatchObject({ it: 'couch', switched: 'window' })
    expect(director.using).toEqual(['window'])
    ask('Turn it off')
    run()
    expect(director.using).toEqual([])
  })

  test('"that" is what the visitor points at, for a moment', () => {
    const { ask, run, see } = on()
    expect(ask('What is that?').actions).toEqual([])
    see({ aim: { x: -3.4, z: -0.8 } })
    run(0.1, () => false)
    expect(ask('What is that?').actions).toEqual([{ do: 'show', what: 'window' }])
    run(12, () => false)
    expect(ask('Touch that').actions).toEqual([])
    // Pointing at bare floor names nothing.
    see({ aim: { x: 1.4, z: 1 } })
    run(0.1, () => false)
    expect(ask('Go to that thing').actions).toEqual([])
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

test.each([
  ['a headset', undefined, 0.83],
  ['slim glasses', 0.6, 0.48],
  ['a phone held upright', 0.38, 0.26],
  ['one that shows less', 0.28, 0.17]
])('comes along where %s shows it', (_, view, off) => {
  const start = { x: 0, z: -1.6, yaw: 0 }
  const { director, ask, see, run } = on({ ...emptyStage, start }, { solid: true })
  const viewer = { x: 0, z: 0 }
  see({ viewer, look: 0, view, area: { bounds: [rect(0, 0, 8, 8)], objects: [], circles: [] } })
  ask('Walk with me')
  run(8, () => false)
  expect(Math.abs(delta(0, heading(viewer, director.position)))).toBeCloseTo(off, 1)
})
