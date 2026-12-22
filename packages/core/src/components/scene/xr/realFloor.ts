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
  /** The visitor's eyes, in the scene. */
  eyes?: Stand
  private room = new Room()
  private hits = new FloorHits()
  private mapped?: Area
  private anchor?: { held: XRAnchor; at: Stand }
  private asked?: object
  private jumped = false
  private last = 0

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
    const share = 1 - Math.exp((-6 * (now - this.last)) / 1000)
    this.last = now

    const anchored = this.anchor && frame.getPose(this.anchor.held.anchorSpace, space)
    const held = anchored && standing(anchored.transform)
    if (held && this.anchor) this.correct(originFor(held, this.anchor.at), share)

    this.room.update(frame, space, pose, now)
    const level =
      floorLevel(this.room.surfaces, eyes) ??
      held?.y ??
      (hit === undefined ? undefined : this.hits.add(hit, eyes.y))
    if (level !== undefined) {
      this.room.level = level
      this.origin.y += (-level - this.origin.y) * (this.found ? share : 1)
      this.found = true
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
