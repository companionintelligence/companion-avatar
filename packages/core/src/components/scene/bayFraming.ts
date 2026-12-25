import type { SceneConfig } from './sceneTypes'

type Vec3 = [number, number, number]
export type Framing = NonNullable<SceneConfig['bayFraming']>
export interface CameraView {
  target: Vec3
  position: Vec3
}

// Distances in metres for a head bone 1.6 m above the floor, 50° vertical FOV.
// The portrait crop leaves extra space for hair, gestures and the tour controls.
const shots = {
  full:  { distance: 2.65, drop: 0.67, lower: 0.45 },
  mid:   { distance: 1.47, drop: 0.30, lower: 0.12 },
  upper: { distance: 1.04, drop: 0.15, lower: 0.02 },
  head:  { distance: 0.73, drop: 0.04, lower: -0.035 }
}

/** Keep the original room camera, including its landscape offset, as the source of truth. */
export function composeView(view: CameraView, shot: Framing, shift: number): CameraView {
  const [x, y, z] = view.target
  if (shot === 'room') return shift ? { ...view, target: [x + shift, y, z] } : view

  // Head location already includes the avatar's rotation and VRM offset.
  const [cx, headY, cz] = view.position
  const dx = cx - x
  const dz = cz - z
  const depth = Math.hypot(dx, dz)
  if (depth < 0.001 || headY <= 0) return view
  const portrait = shift === 0
  const scale = headY / 1.6
  const { distance, drop, lower } = shots[shot]
  const radius = Math.max(0.55, distance * scale * (portrait ? 1.18 : 1))
  return {
    position: [x + (dx / depth) * radius, headY - lower * scale, z + (dz / depth) * radius],
    target: [x + shift * radius / 2.27, headY - drop * scale, z]
  }
}

/** A straight dolly from behind the presenter could pass through their head. Cut instead. */
export function canDolly(from: Vec3, room: CameraView): boolean {
  const [x, , z] = room.target
  const dx = room.position[0] - x
  const dz = room.position[2] - z
  return (from[0] - x) * dx + (from[2] - z) * dz > 0.4 * Math.hypot(dx, dz)
}
