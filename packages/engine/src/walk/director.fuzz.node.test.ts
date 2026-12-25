import { expect, test } from 'vitest'
import { MOVES, type Action } from './commands'
import { Director, type Frame, type Stage } from './director'
import { delta, distance, free, heading, personalSpace, step, type Point } from './navigation'

/** The same numbers every time for the same seed, 0 to 1. */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
type Dice = ReturnType<typeof dice>
const between = (roll: Dice, low: number, high: number) => low + roll() * (high - low)
const pick = <T>(roll: Dice, list: readonly T[]) => list[Math.floor(roll() * list.length)]

/** A room of any size with a table, a shelf, a pillar, two things to look at and a couch, wherever they fall. */
function aRoom(roll: Dice) {
  const [width, depth] = [between(roll, 3, 8), between(roll, 3, 8)]
  const somewhere = () => ({
    x: between(roll, -width / 2, width / 2),
    z: between(roll, -depth / 2, depth / 2)
  })
  const box = ({ x, z }: Point, w: number, d: number): Point[] => [
    { x: x - w / 2, z: z - d / 2 },
    { x: x + w / 2, z: z - d / 2 },
    { x: x + w / 2, z: z + d / 2 },
    { x: x - w / 2, z: z + d / 2 }
  ]
  const floor = {
    bounds: [box({ x: 0, z: 0 }, width, depth)],
    objects: [
      box(somewhere(), between(roll, 0.5, 1.6), between(roll, 0.4, 1)),
      box(somewhere(), between(roll, 0.2, 0.4), between(roll, 0.6, 1.8))
    ],
    circles: [{ ...somewhere(), radius: between(roll, 0.1, 0.5) }]
  }
  const open = () => {
    for (;;) {
      const spot = somewhere()
      if (free(spot, floor)) return spot
    }
  }
  const things = ['lamp', 'clock'].map((id) => {
    const { x, z } = somewhere()
    return { id, label: id, words: [id], at: [x, between(roll, 0.2, 2.4), z] as const }
  })
  const seats = [
    { id: 'couch', label: 'couch', words: ['couch'], ...somewhere(), yaw: roll() * 6, height: 0.45 }
  ]
  const stage: Stage = { floor, start: { ...open(), yaw: roll() * 6 }, things, seats }
  return { stage, open }
}

function anOrder(roll: Dice): Action {
  const what = pick(roll, ['lamp', 'clock', 'couch'])
  const metres = pick(roll, [0.65, 2, 6])
  const side = pick(roll, ['left', 'right'] as const)
  return pick<Action>(roll, [
    { do: 'stop' },
    { do: 'stay' },
    { do: 'follow' },
    { do: 'come' },
    { do: 'closer', metres },
    { do: 'back', metres },
    { do: 'ahead', metres },
    { do: 'side', side, metres },
    { do: 'turn', side },
    { do: 'front' },
    { do: 'behind' },
    { do: 'aside' },
    { do: 'round', what },
    { do: 'orbit' },
    { do: 'stroll' },
    { do: 'go', to: what },
    { do: 'go', to: what, how: 'quickly' },
    { do: 'point', at: what },
    { do: 'show', what },
    { do: 'touch', what: 'lamp' },
    { do: 'tour' },
    { do: 'resume' },
    { do: 'there' },
    { do: 'explore' },
    { do: 'sit' },
    { do: 'stand' },
    { do: 'perform', move: pick(roll, MOVES) },
    { do: 'hand', way: 'five' },
    { do: 'home' }
  ])
}

/**
 * Half a minute of random orders at random moments, for somebody who walks about, points, steers and changes their
 * mind. Then they stand still and send it home. Returns the rules it broke.
 */
function visit(seed: number) {
  const roll = dice(seed)
  const { stage, open } = aRoom(roll)
  const { floor, seats, things } = stage
  const broken = new Set<string>()
  const answered: string[] = []
  let [t, gesture] = [0, 0]
  const director = new Director(stage, {
    random: roll,
    onEvent(event) {
      if (event.type === 'perform') gesture = t + between(roll, 0.5, 4)
      if (event.type === 'done' || event.type === 'refused') answered.push(event.action.do)
    }
  })
  // On a flat screen the visitor is a camera, and there is nobody to keep clear of.
  director.solid = roll() < 0.6
  const { walker } = director
  let [viewer, goal, aim] = [open(), open(), open()]
  let [next, steering, stopped] = [0, [0, 0], undefined as Point | undefined]

  const tick = (dt: number) => {
    const [before, yaw, near] = [{ ...director.position }, director.yaw, distance(director.position, viewer)]
    const frame: Frame = { viewer, look: heading(viewer, before), aim, gesturing: t < gesture }
    director.steer(steering[0], steering[1], dt)
    director.tick(dt, frame)
    t += dt

    const { position } = director
    const moved = distance(before, position)
    if (![position.x, position.z, director.yaw, walker.speed].every(Number.isFinite))
      broken.add('has no place')
    if (moved > dt * 2.1) broken.add(`jumps ${moved.toFixed(2)} m`)
    if (Math.abs(delta(yaw, director.yaw)) > dt * 5.7) broken.add('spins round in a frame')
    // Its feet leave open floor only to get into a seat and out of it.
    const seat = seats.some((seat) => distance(seat, position) < 1.35)
    if (moved && !seat && !free(position, floor)) broken.add('walks through something')
    const [close, room] = [
      distance(position, viewer),
      director.steering || seat ? 0.55 : personalSpace - 0.03
    ]
    if (moved && director.solid && close < Math.min(near - 1e-6, room)) broken.add('walks into the visitor')
    if (stopped && distance(stopped, position) > 1e-6) broken.add('moves after a stop')
    const { point, current } = director
    const asked = current?.do === 'show' ? current.what : current?.do === 'point' ? current.at : undefined
    const thing = things.find(({ id }) => id === asked)
    if (point && thing && point !== thing.at) broken.add('points at something else')
  }

  while (t < 30) {
    const dt = pick(roll, [1 / 120, 1 / 60, 1 / 30, 0.1])
    if (roll() < dt / 5) [goal, aim] = [open(), open()]
    if (roll() < dt / 8) steering = roll() < 0.4 ? [between(roll, -1, 1), between(roll, -1, 1)] : [0, 0]
    if (distance(viewer, goal) > 0.05) viewer = step(viewer, heading(viewer, goal), dt)
    if (t > next) {
      next = t + between(roll, 0.1, 6)
      const order = anOrder(roll)
      director.order([order])
      // Somebody close by makes it move out of their way, and it finishes sitting down or getting up.
      const free = director.posture === 'stand' && !director.solid
      stopped = order.do === 'stop' && free ? { ...director.position } : undefined
    }
    if (steering.some(Boolean)) stopped = undefined
    tick(dt)
  }

  ;[steering, stopped] = [[0, 0], undefined]
  answered.length = 0
  director.order([{ do: 'home' }])
  while (t < 90 && director.busy) tick(1 / 30)
  if (!answered.includes('home')) broken.add('never gets home, and does not say why')
  for (const end = t + 3; t < end; ) tick(1 / 30)
  const rest = { ...director.position }
  for (const end = t + 3; t < end; ) tick(1 / 30)
  if (distance(rest, director.position) > 1e-3) broken.add('never comes to rest')
  return [...broken]
}

// Bound the work per case on slow runners and report the exact seed to replay.
test.each(Array.from({ length: 200 }, (_, seed) => seed))(
  'keeps to the rules of a shared floor, whatever it is asked and whenever (seed %i)',
  (seed) => expect(visit(seed)).toEqual([])
)
