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
