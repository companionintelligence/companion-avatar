import { delta, heading, type Area, type Point, type Pose, type Surface } from '@ci-avatar/engine/walk'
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

  /** Leave it where it stands after all. */
  keep() {
    if (this.placed) this.state = 'here'
  }

  turn(by: number) {
    this.turned += by
  }
}
