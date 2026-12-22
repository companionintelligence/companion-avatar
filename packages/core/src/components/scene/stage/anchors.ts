import type { Object3D } from 'three'
import type { Pose } from '@ci-avatar/engine/walk'
import { director, sight } from '../../../services/stage'
import { seatDrop, type Anchor } from './onlooker'

export interface Anchors {
  /** The avatar's place in the scene, at life size. Views are kept as they are from here. */
  start: Anchor
  /** Its feet, wherever they are now. */
  feet: Anchor
  /** The same, moved with the body into a seat. */
  now: Anchor
}

/** A pose on the stage as the drawn world has it, which the visitor may have moved, turned or resized. */
export function stageAnchors(world: Pick<Object3D, 'position' | 'rotation' | 'scale'> | null): Anchors {
  const scale = world?.scale.x ?? 1
  const turned = world?.rotation.y ?? 0
  const at = (pose: Pose, size: number, sunk = 0): Anchor => {
    // The hips end up behind the feet by about as much as the head comes down.
    const [x, z] = [pose.x - Math.sin(pose.yaw) * sunk, pose.z - Math.cos(pose.yaw) * sunk].map(
      (v) => v * scale
    )
    return {
      x: (world?.position.x ?? 0) + x * Math.cos(turned) + z * Math.sin(turned),
      y: (world?.position.y ?? 0) - sunk * scale,
      z: (world?.position.z ?? 0) - x * Math.sin(turned) + z * Math.cos(turned),
      yaw: pose.yaw + turned,
      size
    }
  }
  const pose = { ...director.position, yaw: director.yaw }
  const size = sight.size / sight.life
  return {
    start: at(director.stage.start, 1),
    feet: at(pose, size),
    now: at(pose, size, director.seating * seatDrop * sight.size)
  }
}
