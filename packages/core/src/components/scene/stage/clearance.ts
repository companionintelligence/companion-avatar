import { crosses, inside, type Point } from '@ci-avatar/engine/walk'
import { Raycaster, Vector3, type Object3D } from 'three'
import { roomName } from '../environment/scenes'
import type { Place } from './onlooker'

const ray = new Raycaster()
const [origin, direction] = [new Vector3(), new Vector3()]

/** How far one can go from a place before one of the room's own walls or things is in the way, up to `far`. */
export function clearance(world: Object3D | null, from: Place, way: Place, far: number): number {
  const room = world?.getObjectByName(roomName)
  if (!room) return far
  ray.set(origin.copy(from), direction.copy(way).normalize())
  ray.far = far
  return ray.intersectObject(room, true)[0]?.distance ?? far
}

/** How far a visitor can go from what they look at where nothing is in the way, metres. */
export const farthest = 10
/** How near a camera may come to a wall with its back, metres. */
const elbow = 0.35

/** How far a camera can back away from a place before it has its back to a wall, up to `far`. */
export function retreat(world: Object3D | null, from: Place, way: Place, far: number): number {
  // It may stand in a doorway, so the look begins a step ahead.
  const step = elbow / Math.hypot(way.x, way.y, way.z)
  const start = { x: from.x - way.x * step, y: from.y - way.y * step, z: from.z - way.z * step }
  return Math.max(0, clearance(world, start, way, far + elbow * 2) - elbow * 2)
}

/** How far one can go over a floor from a place before its edge, up to `far`. From off the floor, none of the way. */
export function overFloor(outline: readonly Point[], from: Point, way: Point, far = farthest): number {
  if (!inside(from, outline)) return 0
  const length = Math.hypot(way.x, way.z)
  if (!length) return far
  const at = (off: number) => ({ x: from.x + (way.x / length) * off, z: from.z + (way.z / length) * off })
  if (!crosses(from, at(far), outline)) return far
  // The first edge on the way, found by halves: to a millimetre in ten metres.
  let [on, off] = [0, far]
  while (off - on > 1e-3) {
    const half = (on + off) / 2
    if (crosses(from, at(half), outline)) off = half
    else on = half
  }
  return on
}

/** Beams hang about this much lower than the rest of a ceiling, metres. */
const beam = 0.2

/** How large an avatar can get where it stands, against life, before its hair meets the ceiling. */
export function headroom(world: Object3D | null, feet: Place, head: number): number {
  // Hair ends about this much higher than the middle of the head.
  const tall = head * 1.15
  const free = clearance(world, { ...feet, y: feet.y + tall }, { x: 0, y: 1, z: 0 }, 4)
  return 1 + Math.max(0, free - beam) / tall
}
