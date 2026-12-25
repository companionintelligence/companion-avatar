import { wholeBody, type Action, type Move, type Point, type Pose } from '@ci-avatar/engine/walk'
import { Tether } from './tether'

export type Triple = [number, number, number]

/** The parts of three's Vector3 the camera and its target are moved through. */
export interface Place {
  x: number
  y: number
  z: number
}

const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const gap = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
/** The turn from one heading to another, the short way round. */
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** How far a seat brings the head down, and behind the feet, for a body of life size, metres. */
export const seatDrop = 0.42

/** What the flat-screen camera needs to know about the avatar. */
export interface Subject extends Point {
  /** Height of its head above the floor. */
  head: number
  /** How large it is now, against life. */
  size: number
  /** Whether it is moving about, getting up or changing size, so the picture may have to change with it. */
  active: boolean
  /** Whether it is still at what it was told to do, a gesture included. */
  busy?: boolean
  /** What it is showing the visitor, which belongs in the picture with it. Its size is width, height, depth. */
  shows?: Place & { size?: readonly [number, number, number] }
  /** Whether it has no body below its head. */
  floats?: boolean
}

export interface Lens {
  /** Tangent of half the vertical field of view. */
  half: number
  /** Tangent of half the horizontal one. */
  wide: number
  /** How much of the picture is free above its middle and to the right of it, 0 to 1. The page covers the rest. */
  top?: number
  right?: number
  /** From here the whole body fits, with room to move, metres. */
  near: number
  /** How much floor the avatar may put between them before the camera comes along, metres. */
  far: number
  /** How far there is floor from a place in a direction, in a room where the visitor's view has to stay over it. */
  floor?: (from: Point, way: Point) => number
  /** How far that view can be above what is looked at, metres. The ceiling is there. */
  over?: number
  /** Cut instead of easing, for someone who has asked for less motion. */
  jump?: boolean
}

/** Orders that take the avatar somewhere, or to something, worth standing back to watch. */
const roams: readonly Action['do'][] = [
  'go',
  'show',
  'use',
  'touch',
  'fetch',
  'tour',
  'resume',
  'there',
  'explore',
  'stroll',
  'round',
  'orbit',
  'aside',
  'side',
  'ahead',
  'sit',
  'home'
]
/** Orders that bring it to the visitor, who waits for it. */
const calls: readonly Action['do'][] = ['come', 'closer', 'front', 'follow', 'back']

/** What an order asks of the camera. A glance is for what is done on the spot, and a close-up would miss. */
function asks(order: Action | 'steer', last?: Move): 'watch' | 'wait' | 'glance' | undefined {
  if (order === 'steer' || roams.includes(order.do)) return 'watch'
  if (calls.includes(order.do)) return 'wait'
  const move = order.do === 'perform' ? order.move : order.do === 'again' ? last : undefined
  const arm = ['point', 'raise', 'hand'].includes(order.do) || (order.do === 'glance' && order.arm)
  return arm || (move && wholeBody.includes(move)) ? 'glance' : undefined
}

/** Seconds of quiet after a glance before the camera returns. */
const settle = 1.2
/** The nearest that a view is ever brought, metres. */
const least = 0.35
/** How eagerly the camera goes to where it should be, a second, and the most it walks, metres a second. */
const eager = 3.4
const pace = 1.7

/** Moves a point as a hand would: it sets off gently, settles gently and never swings past. */
class Easing {
  private speed: Place = { x: 0, y: 0, z: 0 }
  step(point: Place, goal: Place, dt: number, rate: number, most = Infinity) {
    // With its goal always so far off, it would keep to half that far times the rate.
    const share = Math.min(1, (2 * most) / rate / (gap(point, goal) || 1))
    const decay = Math.exp(-rate * dt)
    for (const axis of ['x', 'y', 'z'] as const) {
      const left = (goal[axis] - point[axis]) * share
      const pull = rate * left - this.speed[axis]
      this.speed[axis] = (this.speed[axis] + rate * pull * dt) * decay
      point[axis] += left - (left + pull * dt) * decay
    }
  }
}
const easings = () => ({ camera: new Easing(), target: new Easing(), aside: new Easing() })
const nowhere = () => ({ x: 0, y: 0, z: 0 })

/** Where the visitor looks from, and what at, counted from the avatar. */
interface View {
  from: Place
  at: Place
  /** The way back from there, and how far that goes before there is a wall. */
  back?: Point & { room: number }
}

/**
 * The flat-screen camera while the avatar moves about.
 *
 * It is a person with a place of their own in the room, not a camera on a string. They turn to keep the avatar in
 * the picture, stand far enough back to see all of it, walk along when it goes far, and are in their place again
 * when it returns, so that a thing looks the same whatever came before it. They turn to what they are being shown
 * as well, as far as the avatar stays in the picture. A drag or a pinch gives them another place.
 */
export class Onlooker {
  private last?: Point
  /** How large the avatar was a frame ago. */
  private size?: number
  /** Without one, the view is the visitor's own and only goes along with the avatar. */
  private view?: View
  /** Whether it stands back to see everything, waits to be come to, or is on its way back to its view. */
  private mode: 'watch' | 'wait' | 'return' = 'watch'
  /** Seconds since what it glanced at was over. Undefined when it is not a glance. */
  private quiet?: number
  /** How far the view is turned from the avatar to what it shows (x), and raised to it (y), radians. */
  private aside = nowhere()
  /** What that has added to the point looked at. */
  private added = nowhere()
  private easing = easings()
  /** Holds the visitor's own view over the floor, and how much higher it is while it has been brought in close. */
  private readonly tether = new Tether()
  private lift = 0
  /** How close and how far off the visitor can zoom there, metres. Undefined where nothing holds them. */
  held?: { near: number; far: number }

  /** A new scene or a new character: nothing to carry over. */
  reset() {
    this.last = undefined
    this.size = undefined
    this.letGo()
  }

  /**
   * The visitor has taken hold of the view, which is theirs from here. If it is turned to something beside the
   * avatar just now, it still turns back by itself, or the avatar would be at the edge of every picture after it.
   */
  grasp() {
    this.view = undefined
    this.quiet = undefined
    this.easing = { ...easings(), aside: this.easing.aside }
  }

  /** Another view has been chosen for the visitor, and set. */
  letGo() {
    this.view = undefined
    this.quiet = undefined
    this.aside = nowhere()
    this.added = nowhere()
    this.easing = easings()
    this.tether.drop()
    this.lift = 0
  }

  /** Whether the picture is this camera's to choose. */
  get managing() {
    return !!this.view
  }
  /** Whether it is watching the avatar do something, or waiting for it. */
  get watching() {
    return !!this.view && this.mode !== 'return'
  }

  /** Walk to a view of the avatar, whose place is `here`, and leave it to the visitor there. */
  goTo([x, y, z]: Triple, [ax, ay, az]: Triple, here: Point) {
    this.lift = 0
    this.view = { from: { x, y, z }, at: { x: ax - here.x, y: ay, z: az - here.z } }
    this.mode = 'return'
    this.quiet = undefined
  }

  /** An order has begun, or the visitor steers. `room` tells how far one can go from a place in a direction. */
  heed(
    order: Action | 'steer',
    camera: Place,
    target: Place,
    room: (from: Place, way: Point) => number,
    last?: Move
  ) {
    const asked = asks(order, last)
    if (!asked || (asked === 'wait' && !this.view)) return
    if (asked === 'glance' && this.watching && this.quiet === undefined) return
    this.mode = asked === 'wait' ? 'wait' : 'watch'
    this.quiet = asked === 'glance' ? 0 : undefined

    const { added, last: avatar = target } = this
    // It sets off from where it is, raised or not.
    this.lift = 0
    this.view ??= {
      from: { x: camera.x, y: camera.y, z: camera.z },
      at: { x: target.x - added.x - avatar.x, y: target.y - added.y, z: target.z - added.z - avatar.z }
    }
    const { from, at, back } = this.view
    if (back) return
    const [x, z] = [from.x - at.x - avatar.x, from.z - at.z - avatar.z]
    const away = Math.hypot(x, z)
    const way = away > 1e-3 ? { x: x / away, z: z / away } : { x: 0, z: 1 }
    this.view.back = { ...way, room: Math.max(0, room(from, way)) }
  }

  /** Where to stand while the avatar is there. */
  private stand(avatar: Point, camera: Place, { near, far }: Lens): Place {
    const { view, mode } = this
    if (view && mode === 'return') return view.from
    const from = view && mode === 'watch' ? view.from : camera
    const [x, z] = [avatar.x - from.x, avatar.z - from.z]
    const away = Math.hypot(x, z)
    if (away > far) {
      const share = 1 - far / away
      return { x: from.x + x * share, y: from.y, z: from.z + z * share }
    }
    const back = mode === 'watch' && view?.back
    if (!back || away >= near) return from
    // Straight back, until there is floor enough between the two. Straight away from the avatar would swing about
    // as it passes.
    const off = x * back.z - z * back.x
    const further = clamp(x * back.x + z * back.z + Math.sqrt(near * near - off * off), 0, back.room)
    return { x: from.x + back.x * further, y: from.y, z: from.z + back.z * further }
  }

  /** Brings a view closer that would leave the room, and up to the face, which is what one looks at from there. */
  private hold(
    dt: number,
    avatar: Subject,
    camera: Place,
    target: Place,
    { floor, over = Infinity }: { floor: NonNullable<Lens['floor']>; over?: number }
  ) {
    const off = gap(camera, target)
    const way = { x: camera.x - target.x, z: camera.z - target.z }
    // The visitor may be looking at something that stands beside the floor.
    const free = Math.max(least, floor(target, way) || floor(avatar, way))
    // As far as the wall, or up to the ceiling if that comes first at this slant.
    const most = Math.min(
      (free * off) / Math.max(flat(camera, target), 0.01),
      (Math.max(least, over) * off) / Math.max(camera.y - target.y, 0.01)
    )
    const next = this.tether.step(off, most, dt)
    this.lift = Math.max(0, avatar.head - target.y) * this.tether.pull
    camera.x = target.x + (way.x * next) / off
    camera.y = target.y + ((camera.y - target.y) * next) / off + this.lift
    camera.z = target.z + (way.z * next) / off
    target.y += this.lift
    this.held = { near: next, far: Math.max(most, next) }
  }

  /** Move the camera and what it looks at by one frame. */
  update(dt: number, avatar: Subject, camera: Place, target: Place, lens: Lens) {
    const { half, wide, top = 0.88, floor, jump = false } = lens
    const { easing } = this
    const from = this.last ?? avatar
    const [dx, dz] = [avatar.x - from.x, avatar.z - from.z]
    // Of a body that grows or shrinks, the look keeps to the same part.
    const grown = avatar.size / (this.size ?? avatar.size)
    this.last = { x: avatar.x, z: avatar.z }
    this.size = avatar.size
    target.x += dx - this.added.x
    target.y = (target.y - this.added.y - this.lift) * grown
    target.z += dz - this.added.z
    camera.y -= this.lift
    this.lift = 0
    this.held = undefined
    if (!this.view) {
      // Two fingers push the whole view along, and with it what it looks at. The avatar goes no further than to the
      // edge of the picture, or it would soon be lost. Nor does the look go off a floor that it has to stay over.
      const away = gap(camera, target)
      const [x, z] = [target.x - avatar.x, target.z - avatar.z]
      const off = Math.hypot(x, z)
      const most = Math.min(wide * away, floor?.(avatar, { x, z }) ?? off)
      const beside = Math.max(0, 1 - most / (off || 1))
      const above = Math.max(0, target.y - avatar.head - half * away * 0.8)
      for (const place of [camera, target]) {
        place.x -= x * beside
        place.y -= above
        place.z -= z * beside
      }
      if (floor) this.hold(dt, avatar, camera, target, { floor, over: lens.over })
    } else this.tether.drop()
    const ease = (easing: Easing, point: Place, goal: Place, rate: number, most?: number) => {
      if (jump) [point.x, point.y, point.z] = [goal.x, goal.y, goal.z]
      else easing.step(point, goal, dt, rate, most)
    }

    if (this.quiet !== undefined && this.watching) {
      this.quiet = avatar.busy ? 0 : this.quiet + dt
      if (this.quiet > settle) this.mode = 'return'
    }
    const { view, managing, watching } = this
    if (view) view.at.y *= grown
    const returning = managing && !watching
    if (view && returning) {
      view.from.x += dx
      view.from.z += dz
    }
    ease(easing.camera, camera, this.stand(avatar, camera, lens), eager, pace)

    // From afar the whole body is the picture. Up close it is the face, which must never leave the frame:
    // look no lower than leaves the head just inside the top edge. It is round, and of a tall avatar close by the
    // brow is higher in the picture than the crown.
    const away = flat(camera, target)
    const [up, round] = [avatar.head - camera.y, avatar.head * 0.12]
    const highest = Math.atan2(up, away) + Math.asin(Math.min(1, round / Math.hypot(up, away)))
    const lowest = camera.y + away * Math.tan(highest - Math.atan(half) * top)
    // Where there is a bar over the top of the picture there are buttons over the foot of it, too.
    const middle = avatar.head * (avatar.floats ? 1 : top < 0.8 ? 0.5 : 0.6)
    const low = target.y < lowest && (watching || (!managing && avatar.active))
    const y = low ? lowest : watching ? Math.max(middle, lowest) : target.y
    const at = view
      ? { x: avatar.x + view.at.x, y: returning ? view.at.y : y, z: avatar.z + view.at.z }
      : { x: target.x, y, z: target.z }
    ease(easing.target, target, at, low ? 8 : 4)

    const { aside } = this
    const beside = watching && avatar.shows ? turned(avatar, avatar.shows, camera, target, lens) : ahead
    // Slower than the rest, so that the eye can follow.
    ease(easing.aside, aside, beside, 3)
    const off = gap(aside, ahead)
    if (view && returning && gap(camera, view.from) + gap(target, at) + off < 1e-3) return this.letGo()
    if (off < 1e-4) {
      this.added = nowhere()
      return
    }
    const [x, z] = [target.x - camera.x, target.z - camera.z]
    const [sin, cos] = [Math.sin(aside.x), Math.cos(aside.x)]
    const pitch = Math.atan2(target.y - camera.y, away)
    this.added = {
      x: x * cos + z * sin - x,
      y: away * (Math.tan(pitch + aside.y) - Math.tan(pitch)),
      z: z * cos - x * sin - z
    }
    target.x += this.added.x
    target.y += this.added.y
    target.z += this.added.z
  }
}

const ahead = nowhere()

/** How far to turn and raise a view for something beside the avatar or above it, and still see the avatar. */
function turned(
  avatar: Subject,
  thing: NonNullable<Subject['shows']>,
  camera: Place,
  target: Place,
  { half, wide, top = 0.88, right = 1 }: Lens
): Place {
  const bearing = (to: Point) => Math.atan2(to.x - camera.x, to.z - camera.z)
  const pitch = (y: number, away: number) => Math.atan2(y - camera.y, Math.max(away, 0.3))
  const middle = bearing(target)
  const [side, body] = [turnTo(middle, bearing(thing)), turnTo(middle, bearing(avatar))]
  // The free edges of the picture. A bearing grows to the left.
  const [most, least] = [Math.atan(wide), -Math.atan(wide * right)]
  const [far, [width, height, depth]] = [flat(camera, thing), thing.size ?? [0, 0, 0]]
  const across = width * Math.abs(Math.cos(bearing(thing))) + depth * Math.abs(Math.sin(bearing(thing)))
  // All of it if it fits, or else the middle of it. Something small stays clear of the edge as well.
  const reach = Math.max(Math.atan2(across / 2, far), most * 0.17)
  const [low, high] = [side + reach - most * 0.95, side - reach - least * 0.95]
  const wanted = low > high ? (low + high) / 2 : clamp(0, low, high)
  // The avatar is half a metre across, and all of that stays in.
  const shoulder = Math.atan2(0.32, flat(camera, avatar))
  const turn = clamp(wanted, Math.min(0, body + shoulder - most), Math.max(0, body - shoulder - least))
  const level = pitch(target.y, flat(camera, target))
  const over = Math.max(
    pitch(thing.y, far) - Math.atan(half * top * 0.85),
    pitch(thing.y + height / 2, far) - Math.atan(half * top * 0.97)
  )
  // The face goes no lower than a little under the middle.
  const spare = pitch(avatar.head, flat(camera, avatar)) - level + Math.atan(half * 0.25)
  return { x: turn, y: clamp(over - level, 0, Math.max(0, spare)), z: 0 }
}

/** Where a view belongs: the spot the avatar is on, the way it faces, its size, and how far a seat lowers it. */
export interface Anchor extends Pose {
  y: number
  size: number
}

/** Where a point fixed to the avatar goes when the avatar moves, turns or grows from one state to another. */
export function carry([x, y, z]: Triple, from: Anchor, to: Anchor): Triple {
  const turn = to.yaw - from.yaw
  const grown = to.size / from.size
  const [sin, cos] = [Math.sin(turn) * grown, Math.cos(turn) * grown]
  const [dx, dz] = [x - from.x, z - from.z]
  return [to.x + dx * cos + dz * sin, to.y + (y - from.y) * grown, to.z - dx * sin + dz * cos]
}

/** How far a finger may slip during a tap, pixels. */
export const slip = 6

/**
 * Whether the pointer moved so far between down and up that it was dragging the view. A headset's ray and a
 * fingertip have no pixels to count, and the pointer events library throws when it is asked for them.
 */
export function wasDrag(event: { readonly delta?: number }): boolean {
  try {
    return (event.delta ?? 0) > slip
  } catch {
    return false
  }
}

/** Which way to look from one point to see another, for a body facing `yaw`: left and up are positive. */
export function lookAngles(
  eye: Place,
  yaw: number,
  target: Place
): { yaw: number; pitch: number; distance: number } {
  const [dx, dy, dz] = [target.x - eye.x, target.y - eye.y, target.z - eye.z]
  const level = Math.hypot(dx, dz)
  const turn = Math.atan2(dx, dz) - yaw
  return {
    yaw: level < 1e-3 ? 0 : Math.atan2(Math.sin(turn), Math.cos(turn)),
    pitch: Math.atan2(dy, Math.max(level, 1e-3)),
    distance: level
  }
}
