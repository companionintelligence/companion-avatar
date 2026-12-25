import { Matrix4, Vector3 } from 'three'
import { abreast, passage, seatDepth, type Pose, type Seat } from './director'
import {
  crosses,
  distance,
  free,
  heading,
  inside,
  segmentDistance,
  step,
  type Area,
  type Point
} from './navigation'

/** A flat surface the device has found, in the session's own space, metres. */
export interface Surface {
  /** What the device takes it for, in lower case: floor, table, couch. Most phones do not say. */
  label?: string
  upright: boolean
  points: (Point & { y: number })[]
}

export function surfacesIn(frame: XRFrame, space: XRReferenceSpace): Surface[] {
  const found: Surface[] = []
  for (const plane of frame.detectedPlanes ?? []) {
    const pose = frame.getPose(plane.planeSpace, space)
    if (!pose || plane.polygon.length < 3) continue
    const at = new Matrix4().fromArray(pose.transform.matrix)
    found.push({
      label: plane.semanticLabel?.toLowerCase(),
      upright: plane.orientation === 'vertical',
      points: plane.polygon.map((p) => new Vector3(p.x, p.y, p.z).applyMatrix4(at))
    })
  }
  return found
}

const middle = (points: readonly number[]) => points.reduce((sum, v) => sum + v, 0) / points.length

/**
 * Whether something at this height can be the floor for eyes at that one: far enough below them for someone
 * on a low seat, and no further than for someone tall. A table is nearer.
 */
export const underfoot = (y: number, eye: number) => eye - y > 0.85 && eye - y < 2.3

/**
 * The height of the floor: a surface that the device calls the floor, the one underfoot when there are
 * several, or else the lowest one that a person could be standing on. Undefined until there is one.
 */
export function floorLevel(surfaces: readonly Surface[], eye: Point & { y: number }): number | undefined {
  const flat = surfaces
    .filter(({ upright }) => !upright)
    .map((surface) => ({ ...surface, y: middle(surface.points.map((p) => p.y)) }))
    .filter(({ y }) => underfoot(y, eye.y))
  const floors = flat.filter(({ label }) => label === 'floor')
  if (floors.length) return (floors.find(({ points }) => inside(eye, points)) ?? floors[0]).y
  const unnamed = flat.filter(({ label }) => !label)
  return unnamed.length ? Math.min(...unnamed.map(({ y }) => y)) : undefined
}

/** What a device can call something to sit on, and what people call it. */
const seating: Record<string, Pick<Seat, 'label' | 'words'>> = {
  couch: { label: 'Couch', words: ['couch', 'sofa', 'settee'] },
  bench: { label: 'Bench', words: ['bench'] },
  chair: { label: 'Chair', words: ['chair'] },
  stool: { label: 'Stool', words: ['stool'] }
}
/** Heights a body can sit down on, metres. */
const sittable = { least: 0.28, most: 0.6 }
/** Room a seated body takes to each side, and how far behind the front edge its hips go, metres. */
const [elbow, inset] = [0.3, 0.2]

/** Whether a surface stands in the way of somebody on a floor at this level. */
const inTheWay = ({ label, points }: Surface, level: number) => {
  const heights = points.map((p) => p.y - level)
  return label !== 'door' && Math.min(...heights) < 1.9 && Math.max(...heights) > 0.13
}

/** What legs keep from a table that the body leans over, and a body from anything taller, metres. */
const slim = { least: 0.1, body: 0.22, knee: 0.6 }
/** How far somebody goes along a gap that is too narrow for a walk, metres. */
const edging = 0.8

/** Tells whether somebody gets straight from one spot to another between things that a walk would keep clear of. */
function squeezes(surfaces: readonly Surface[], level: number, { bounds, circles }: Area) {
  const things = surfaces.filter((surface) => inTheWay(surface, level))
  const all = [
    ...bounds.map((outline) => ({ outline, keep: slim.body })),
    ...things.map(({ upright, points }) => ({
      outline: points,
      keep: !upright && points.every((p) => p.y - level < slim.knee) ? slim.least : slim.body
    }))
  ]
  return (a: Point, b: Point) =>
    !circles.some((c) => segmentDistance(c, a, b) < slim.body + c.radius) &&
    !all.some(
      ({ outline, keep }) =>
        crosses(a, b, outline) ||
        outline.some((p, i) => {
          const q = outline[(i + 1) % outline.length]
          return Math.min(segmentDistance(p, a, b), segmentDistance(a, p, q), segmentDistance(b, p, q)) < keep
        })
    )
}

/**
 * Where along a seat to sit: over its long side, near the middle of it, with floor in front to come from. When a low
 * table stands before all of it, the way in is `from` an end.
 */
function sitOn(
  points: readonly Point[],
  area: Area,
  viewer: Point,
  fits: (a: Point, b: Point) => boolean
): (Pose & Pick<Seat, 'from'>) | undefined {
  const centre = { x: middle(points.map((p) => p.x)), z: middle(points.map((p) => p.z)) }
  const edges = points.map((from, i) => ({ from, to: points[(i + 1) % points.length] }))
  const longest = Math.max(...edges.map(({ from, to }) => distance(from, to)))
  const places = edges
    .flatMap(({ from, to }) => {
      const length = distance(from, to)
      if (length < 0.4 || length < longest * 0.8) return []
      const along = heading(from, to)
      const half = step(from, along, length / 2)
      const side = along + Math.PI / 2
      const out = distance(step(half, side, 0.1), centre) > distance(half, centre) ? side : side + Math.PI
      const spare = Math.max(0, length / 2 - elbow)
      // Counted out. A spare that is only a rounding error would never add up to anything.
      return Array.from({ length: 17 }, (_, i) => {
        const off = ((i - 8) / 8) * spare
        const hips = step(step(half, along, off), out, -inset)
        const feet = step(hips, out, seatDepth)
        // A couch in the middle of a room is sat on from the visitor's side.
        return { hips, feet, along, out, cost: Math.abs(off) + distance(feet, viewer) * 0.3 }
      })
    })
    // The visitor may be sitting here.
    .filter(({ hips, feet }) => Math.min(distance(hips, viewer), distance(feet, viewer)) >= abreast)
    .sort((a, b) => a.cost - b.cost)
  const pose = ({ hips, out }: (typeof places)[number]): Pose => ({
    ...hips,
    yaw: Math.atan2(Math.sin(out), Math.cos(out))
  })
  const open = places.find(({ hips, feet, out }) => {
    // Floor on the far side of a wall, or of a narrow table, is not in front of it.
    const front = step(hips, out, inset + 0.01)
    return [0.2, 0.3, 0.42, 0.55]
      .map((ahead) => step(feet, out, ahead))
      .some((spot) => free(spot, area) && !area.objects.some((thing) => crosses(front, spot, thing)))
  })
  if (open) return pose(open)
  for (const place of places) {
    const { feet, along, out } = place
    if (!fits(feet, feet)) continue
    for (let far = 0.1; far <= edging; far += 0.1)
      for (const way of [along, along + Math.PI])
        for (const ahead of [0.06, 0.16, 0.26]) {
          const from = step(step(feet, way, far), out, ahead)
          // Not past the visitor's knees.
          if (!free(from, area) || !fits(from, feet) || segmentDistance(viewer, from, feet) < abreast)
            continue
          return { ...pose(place), from }
        }
  }
  return undefined
}

/** The places to sit among what the device has named, for a floor at this level. */
export function seatsIn(surfaces: readonly Surface[], level: number, area: Area, viewer: Point): Seat[] {
  const seats: Seat[] = []
  const fits = squeezes(surfaces, level, area)
  for (const { label = '', upright, points } of surfaces) {
    const kind = seating[label]
    const height = middle(points.map((p) => p.y)) - level
    if (!kind || upright || height < sittable.least || height > sittable.most) continue
    const pose = sitOn(points, area, viewer, fits)
    const same = seats.filter((seat) => seat.label === kind.label).length
    if (pose) seats.push({ id: same ? `${label}-${same + 1}` : label, ...kind, ...pose, height })
  }
  return seats
}

/** The seat on the couch or chair at this spot, among the seats found there before. */
export function seatAt(spot: Point | undefined, surfaces: readonly Surface[], seats: readonly Seat[]) {
  const here = surfaces.filter(({ label = '', points }) => seating[label] && spot && inside(spot, points))
  return seats.find((seat) => here.some(({ points }) => inside(seat, points)))
}

/** Something upright from above: the line that it stands on, from one end to the other. */
type Line = readonly [Point, Point]
const footOf = (points: readonly Point[]): Line => {
  const farFrom = (a: Point) => points.reduce((b, p) => (distance(a, p) > distance(a, b) ? p : b), a)
  const end = farFrom(points[0])
  return [end, farFrom(end)]
}

/** The thickest wall that a door is taken to lead through, metres. */
const thickest = 0.4

/** From where to where along a wall, or the edge of a floor, a door is in it. Undefined when it is in another one. */
function gapIn([from, to]: Line, [one, two]: Line): [number, number] | undefined {
  const way = heading(from, to)
  const middle = { x: (one.x + two.x) / 2, z: (one.z + two.z) / 2 }
  if (segmentDistance(middle, from, to) > thickest) return undefined
  if (Math.abs(Math.sin(way - heading(one, two))) > 0.3) return undefined
  const along = (p: Point) => distance(from, p) * Math.cos(way - heading(from, p))
  const ends = [one, two].map((p) => Math.max(0, Math.min(distance(from, to), along(p))))
  return [Math.min(...ends), Math.max(...ends)]
}

/** What stands of a wall when the doors in it are open. A headset reports the wall right across them. */
function cutOut(wall: Point[], doors: readonly Line[]): Point[][] {
  let parts = [wall]
  for (const door of doors)
    parts = parts.flatMap((part) => {
      const line = footOf(part)
      const gap = gapIn(line, door)
      if (!gap) return [part]
      const at = (far: number) => step(line[0], heading(...line), far)
      return [
        [line[0], at(gap[0])],
        [at(gap[1]), line[1]]
      ].filter(([a, b]) => distance(a, b) > 0.01)
    })
  return parts
}

const edgesOf = (outline: Point[]) => outline.map((p, i): Line => [p, outline[(i + 1) % outline.length]])

/** The outline of a floor from the far side of a door in its edge all the way round to the near side. */
function openAt(floor: Point[], door: Line): Point[] | undefined {
  // Two outlines make one only when both go round the same way, so the area each sweeps has to be above 0.
  const area = edgesOf(floor).reduce((sum, [a, b]) => sum + a.x * b.z - b.x * a.z, 0)
  const outline = area < 0 ? [...floor].reverse() : floor
  for (const [i, edge] of edgesOf(outline).entries()) {
    const gap = gapIn(edge, door)
    if (!gap || gap[1] - gap[0] < passage) continue
    const [near, far] = gap.map((along) => step(edge[0], heading(...edge), along))
    return [far, ...outline.slice(i + 1), ...outline.slice(0, i + 1), near]
  }
  return undefined
}

/**
 * A floor and all that can be walked to from it, as one outline with a passage through each door. A second door between
 * the same two rooms stays shut: an outline cannot go round a wall that stands free.
 */
function joined(floor: Point[], floors: readonly Point[][], doors: readonly Line[]): Point[] {
  let outline = floor
  let left = floors.filter((other) => other !== floor)
  for (let before = Infinity; left.length < before; ) {
    before = left.length
    for (const door of doors)
      left = left.filter((next) => {
        const [here, there] = [openAt(outline, door), openAt(next, door)]
        if (here && there) outline = [...here, ...there]
        return !(here && there)
      })
  }
  return outline
}

export function corners(points: Point[]) {
  if (points.length !== 4) return false
  const signs = points.map((p, i) => {
    const b = points[(i + 1) % 4],
      c = points[(i + 2) % 4]
    return (b.x - p.x) * (c.z - p.z) - (b.z - p.z) * (c.x - p.x)
  })
  return (
    (signs.every((s) => s > 1) || signs.every((s) => s < -1)) &&
    points.every((p, i) => distance(p, points[(i + 1) % 4]) <= 10)
  )
}

// Normalized screen coordinates, optical-axis depth in meters. Only the projected
// footprints stay in memory. Do not retain images, depth buffers or tracking poses.
export function projectDepth(view: XRView, depth: XRCPUDepthInformation, level = 0) {
  const inv = new Matrix4().fromArray(view.projectionMatrix).invert()
  const world = new Matrix4().fromArray(view.transform.matrix)
  const v = new Vector3()
  const bins = new Map<string, Point & { hits: number }>()
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 22; i++) {
      const u = (i + 0.5) / 22,
        w = (j + 0.5) / 16
      const d = depth.getDepthInMeters(u, w)
      if (!(d > 0.4 && d < 5.5)) continue
      v.set(2 * u - 1, 1 - 2 * w, 0.5).applyMatrix4(inv)
      v.multiplyScalar(-d / v.z).applyMatrix4(world)
      if (!(v.y > level + 0.16 && v.y < level + 1.85)) continue
      const x = Math.round(v.x * 4) / 4,
        z = Math.round(v.z * 4) / 4
      const key = x + ',' + z
      const hit = bins.get(key) ?? { x, z, hits: 0 }
      hit.hits++
      bins.set(key, hit)
    }
  return [...bins.values()].filter((p) => p.hits >= 2)
}

export class Room {
  manual: Point[] = []
  markers: Area['circles'] = []
  area: Area = { bounds: [], objects: [], circles: [] }
  source = 'Waiting for floor'
  depth = false
  /**
   * The floor's height in the session's own space, metres. A headset reports its floor at 0; a phone,
   * or a headset that guessed, can be out by a hand's breadth, and planes are read against this.
   */
  level = 0
  /** Every flat surface last seen. */
  surfaces: readonly Surface[] = []
  private samples = new Map<string, Point & { until: number }>()
  private last = -Infinity
  private floor?: Point[]
  private walls: Point[][] = []
  private doors: Line[] = []
  private guardian?: Point[]
  private bounded?: XRBoundedReferenceSpace
  constructor(bounded?: XRBoundedReferenceSpace) {
    this.bounded = bounded
  }
  update(frame: XRFrame, space: XRReferenceSpace, pose: XRViewerPose, now: number) {
    if (now - this.last < 250) return
    this.last = now
    const viewer = pose.transform.position
    if (this.bounded) {
      const boundary = frame.getPose(this.bounded, space)
      if (boundary && this.bounded.boundsGeometry?.length >= 3) {
        const mat = new Matrix4().fromArray(boundary.transform.matrix)
        this.guardian = this.bounded.boundsGeometry.map((p) => new Vector3(p.x, p.y, p.z).applyMatrix4(mat))
      }
    }
    const floors: Point[][] = [],
      walls: Point[][] = []
    const surfaces = surfacesIn(frame, space)
    // Keep the last known room if a scan temporarily stops reporting planes.
    if (surfaces.length) {
      this.surfaces = surfaces
      this.doors = surfaces.flatMap(({ label, points }) => (label === 'door' ? [footOf(points)] : []))
      for (const { label, upright, points } of surfaces) {
        const low = Math.min(...points.map((p) => p.y)),
          high = Math.max(...points.map((p) => p.y))
        if (
          !upright &&
          high - low < 0.08 &&
          Math.abs(high - this.level) < 0.12 &&
          Math.abs(low - this.level) < 0.12
        )
          floors.push(points)
        else if (inTheWay({ label, upright, points }, this.level))
          walls.push(...(upright ? cutOut(points, this.doors) : [points]))
      }
      const here = floors.find((floor) => inside(viewer, floor))
      if (here) this.floor = joined(here, floors, this.doors)
      if (walls.length) this.walls = walls
    }
    this.depth = false
    try {
      if (pose.views.length && frame.session.depthUsage === 'cpu-optimized') {
        const depth = frame.getDepthInformation(pose.views[0])
        if (depth) {
          for (const p of projectDepth(pose.views[0], depth, this.level)) {
            // A reading is wide enough to shut a doorway, and the frame of the door is known already.
            const framed = this.doors.some((door) => door.some((side) => distance(side, p) < 0.35))
            if (distance(viewer, p) > 0.68 && !framed)
              this.samples.set(p.x + ',' + p.z, { x: p.x, z: p.z, until: now + 3500 })
          }
          this.depth = true
        }
      }
    } catch {
      /* Optional depth may be unavailable for individual frames. */
    }
    for (const [key, p] of this.samples) if (now > p.until) this.samples.delete(key)
    const bounds = [this.floor, this.guardian, this.manual.length === 4 ? this.manual : undefined].filter(
      (x): x is Point[] => !!x
    )
    this.source = this.floor
      ? 'Room floor'
      : this.guardian
        ? 'Play area'
        : bounds.length
          ? 'Marked floor'
          : 'Mark four corners'
    if (this.depth) this.source += ' + depth'
    this.area = {
      bounds,
      objects: this.walls,
      circles: [
        ...this.markers,
        ...Array.from(this.samples.values(), (p) => ({ x: p.x, z: p.z, radius: 0.19 }))
      ]
    }
  }
}
