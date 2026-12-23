import {
  delta,
  heading,
  type Area,
  type Director,
  type Point,
  type Pose,
  type Surface
} from '@ci-avatar/engine/walk'
import { chooseSpot, type Ray, type Spot } from './placing'

/** What a frame has to say about the room. */
export interface Look {
  /** Whether the floor has been found. */
  found: boolean
  /** Where the visitor points, or looks. */
  ray: Ray
  visitor: Point
  area: Area
  surfaces: readonly Surface[]
  /** The furthest spot that can be meant, metres. Left out for a hand that points. */
  most?: number
}

/**
 * Whether the avatar can take in furniture that has just been found. On an errand it may be on its way to a
 * seat that is not where it was. Following somebody into the next room, it has to.
 */
export function notices({ busy, posture, walker }: Director): boolean {
  const roams = walker.mode === 'Follow' || walker.mode === 'Explore'
  return posture === 'stand' && (!busy || roams)
}

/** How long a ring has been where there is no room before the visitor is told, seconds. */
const patience = 0.5

/**
 * Finds the avatar a place in a real room: first a floor, then a spot that the visitor chooses, as often as
 * they like.
 */
export class Placement {
  state: 'looking' | 'placing' | 'here' = 'looking'
  /** Where the ring is, and the way the avatar will face there. */
  spot?: Spot & Pose
  /** Whether it stands somewhere already. */
  placed = false
  /** How far the visitor has turned it from facing them, radians. */
  private turned = 0
  private looked = 0
  private stuck = 0
  /** Seconds to look for a floor before going by the one that the device supposes. */
  private readonly wait: number

  constructor(wait: number) {
    this.wait = wait
  }

  /** Whether there has been no room under the ring for a while. */
  get crowded() {
    return this.stuck > patience
  }

  update(dt: number, { found, ray, visitor, area, surfaces, most }: Look) {
    if (this.state === 'looking') {
      this.looked += dt
      if (found || this.looked > this.wait) this.state = 'placing'
    }
    if (this.state !== 'placing') return
    const spot = chooseSpot(ray, visitor, area, surfaces, most)
    this.spot = { ...spot, yaw: heading(spot, visitor) + this.turned }
    this.stuck = spot.free ? 0 : this.stuck + dt
  }

  /** The visitor has pressed. Returns where the avatar goes, unless there is no room for it. */
  choose(): Pose | undefined {
    if (this.state !== 'placing' || !this.spot?.free) return undefined
    const { x, z, yaw } = this.spot
    this.state = 'here'
    this.placed = true
    return { x, z, yaw: delta(0, yaw) }
  }

  /** Choose again. The avatar stays where it is until then. */
  again() {
    if (!this.placed) return
    this.state = 'placing'
    this.turned = 0
    this.stuck = 0
  }

  /** Bring it back to this spot in front of the visitor. With no room there, they choose another. */
  recall({ x, z, free }: Spot, visitor: Point): Pose | undefined {
    if (!free) {
      this.again()
      return undefined
    }
    this.keep()
    return { x, z, yaw: heading({ x, z }, visitor) }
  }

  /** Leave it where it stands after all. */
  keep() {
    if (this.placed) this.state = 'here'
  }

  turn(by: number) {
    this.turned += by
  }
}
