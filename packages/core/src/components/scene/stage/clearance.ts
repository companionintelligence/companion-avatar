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

/** Beams hang about this much lower than the rest of a ceiling, metres. */
const beam = 0.2

/** How large an avatar can get where it stands, against life, before its hair meets the ceiling. */
export function headroom(world: Object3D | null, feet: Place, head: number): number {
  // Hair ends about this much higher than the middle of the head.
  const tall = head * 1.15
  const free = clearance(world, { ...feet, y: feet.y + tall }, { x: 0, y: 1, z: 0 }, 4)
  return 1 + Math.max(0, free - beam) / tall
}
