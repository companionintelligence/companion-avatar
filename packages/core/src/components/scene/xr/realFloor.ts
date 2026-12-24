import {
  Room,
  delta,
  distance,
  floorLevel,
  type Area,
  type Point,
  type Pose,
  type Surface
} from '@ci-avatar/engine/walk'
import { FloorHits } from './placing'
import { fromOrigin, inScene, originFor, standing, toOrigin, type Ground, type Stand } from './visitor'

/** A correction larger than this is made at once. A smaller one is eased, so nothing twitches. */
const large = { off: 0.25, turned: 0.2 }

/** A level surface this far above the floor is a step, or something to put things on, metres. */
const raised = 0.15
/**
 * How far above the floor that the device supposes the real one can be, metres. A headset knows it well. A
 * phone takes it to be a grown person's height below the hand that holds it.
 */
const trusted = { headset: 0.25, phone: 0.45 }
/** How long a phone looks at a surface higher than that before it goes by it, milliseconds. */
const convinced = 3000
/** No eyes are further above the floor that they stand on, metres. */
const tallest = 2.3

/**
 * The visitor's own floor, in the scene's frame: at height zero, metres.
 *
 * The scene stays where it is, and the origin that the device measures from is moved under it. That happens
 * when the floor turns out to be lower than the device thought, when it corrects itself, and when it is
 * recentered. An avatar that stands in the room stays on its spot through all three.
 */
export class RealFloor implements Ground {
  origin: Stand = { x: 0, y: 0, z: 0, yaw: 0 }
  tracked?: Stand
  /** Floor to walk on and what stands on it. It has no bounds until the device finds some. */
  area: Area = { bounds: [], objects: [], circles: [] }
  surfaces: readonly Surface[] = []
  /** Whether the floor has been seen. Until then it is where the device supposes it to be. */
  found = false
  /** Whether it has just turned out to be lower than it was taken for. The avatar was put on a table. */
  sank = false
  /** The visitor's eyes, in the scene. */
  eyes?: Stand
  private room = new Room()
  private hits = new FloorHits()
  private mapped?: Area
  private anchor?: { held: XRAnchor; at: Stand }
  private asked?: object
  private jumped = false
  private last = 0
  /** How long the middle of the view has been on something that is too high for a floor. */
  private doubted = 0
  private readonly holds: keyof typeof trusted

  constructor(holds: keyof typeof trusted = 'headset') {
    this.holds = holds
  }

  /**
   * A frame in which the device knows where it is. `hit` is the height of a level surface in the middle of
   * the view, which is how a phone that reports no surfaces finds its floor.
   */
  update(frame: XRFrame, space: XRReferenceSpace, pose: XRViewerPose, now: number, hit?: number) {
    const eyes = standing(pose.transform, this.tracked?.yaw)
    this.tracked = eyes
    if (this.jumped && this.eyes) {
      // A recentered device says where it is now, but not where that was. The visitor's head has not moved.
      this.origin = { ...originFor(eyes, this.eyes), y: this.eyes.y - eyes.y }
      this.room.level = -this.origin.y
    }
    this.jumped = false
    const passed = now - this.last
    const share = 1 - Math.exp((-6 * passed) / 1000)
    this.last = now

    const anchored = this.anchor && frame.getPose(this.anchor.held.anchorSpace, space)
    const held = anchored && standing(anchored.transform)
    if (held && this.anchor) this.correct(originFor(held, this.anchor.at), share)

    this.room.update(frame, space, pose, now)
    const met = hit === undefined ? undefined : this.meet(hit, eyes.y, passed)
    const lower = met !== undefined && met < this.room.level - raised
    const level = floorLevel(this.room.surfaces, eyes) ?? (lower ? met : (held?.y ?? met))
    this.sank = false
    if (level !== undefined) {
      // A device that names what it sees does not take a table for the floor.
      const named = this.room.surfaces.some(({ label }) => label)
      this.sank = this.found && !named && level < this.room.level - raised
      this.room.level = level
      this.origin.y += (-level - this.origin.y) * (this.found && !this.sank ? share : 1)
      this.found = true
    }
    if (this.sank && this.anchor) {
      const { at } = this.anchor
      this.pin(frame, space, { x: at.x, z: at.z, yaw: at.yaw - Math.PI })
    }
    if (this.room.area !== this.mapped) this.map()
    this.eyes = inScene(this.origin, eyes)
  }

  /**
   * The device has moved the origin that it measures from. Some say how, as the new one's place in the old.
   * After this it reports the room afresh, and until then the room is where it was.
   */
  reset(moved?: XRRigidTransform) {
    if (moved) {
      const to = inScene(this.origin, standing(moved))
      this.origin = { ...to, yaw: to.yaw - Math.PI }
    }
    this.jumped = !moved
    this.tracked = undefined
    this.hits = new FloorHits()
    this.room = new Room()
    this.room.level = -this.origin.y
  }

  /**
   * Hold on to a place in the room, for the device to say where it is from now on. To be called during a
   * frame. A device that cannot do that is taken at its word about the room.
   */
  pin(frame: XRFrame, space: XRReferenceSpace, at: Pose) {
    this.unpin()
    const asked = (this.asked = {})
    const yaw = at.yaw - this.origin.yaw
    const place = new XRRigidTransform(
      { ...toOrigin(this.origin, at), y: -this.origin.y },
      { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
    )
    void frame.createAnchor?.(place, space)?.then(
      (held) => {
        if (asked !== this.asked) held.delete()
        else this.anchor = { held, at: { x: at.x, y: 0, z: at.z, yaw: at.yaw + Math.PI } }
      },
      () => {}
    )
  }

  unpin() {
    this.asked = undefined
    this.anchor?.held.delete()
    this.anchor = undefined
  }

  /**
   * The middle of the view is on a level surface at this height. That is the floor's height, unless something
   * lower has been seen already, or it is well above where the device supposes the floor.
   */
  private meet(y: number, eye: number, passed: number): number | undefined {
    const level = this.hits.add(y, eye)
    if (level === undefined) return undefined
    const { level: known } = this.room
    if (level < known + (this.found ? raised : trusted[this.holds])) return level
    // The visitor has gone up some stairs.
    if (eye - known > tallest) return level
    if (this.found || this.holds === 'headset') return undefined
    this.doubted += passed
    return this.doubted > convinced ? level : undefined
  }

  /** Move the origin to where it should be, or part of the way there. */
  private correct(to: Pose, share: number) {
    const { origin } = this
    const turned = delta(origin.yaw, to.yaw)
    const part = distance(origin, to) > large.off || Math.abs(turned) > large.turned ? 1 : share
    this.origin = {
      x: origin.x + (to.x - origin.x) * part,
      y: origin.y,
      z: origin.z + (to.z - origin.z) * part,
      yaw: origin.yaw + turned * part
    }
  }

  /** Put what the device has found into the scene. What it no longer reports is kept. */
  private map() {
    const { area, surfaces } = this.room
    this.mapped = area
    const put = (p: Point) => fromOrigin(this.origin, p)
    const known = (now: Point[][], before: Point[][]) =>
      now.length ? now.map((outline) => outline.map(put)) : before
    this.area = {
      bounds: known(area.bounds, this.area.bounds),
      objects: known(area.objects, this.area.objects),
      circles: area.circles.map((circle) => ({ ...put(circle), radius: circle.radius }))
    }
    if (surfaces.length)
      this.surfaces = surfaces.map((surface) => ({
        ...surface,
        points: surface.points.map((p) => ({ ...put(p), y: p.y + this.origin.y }))
      }))
  }
}
