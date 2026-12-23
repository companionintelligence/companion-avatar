import {
  clear,
  distance,
  free,
  heading,
  inside,
  step,
  type Area,
  type Point,
  type Walker
} from './navigation'

export type Relative = 'Come' | 'Closer' | 'Back' | 'Left' | 'Right' | 'Front'

/** Nearest an order may bring the avatar to a person, metres. */
export const closest = 0.98

/** "Come here" is done from this near, metres. */
export const beside = 1.26

/** As far as asked, or the most of it that fits, but never so little that nothing seems to happen. */
export const shorter = (length: number) =>
  [1, 0.85, 0.7, 0.55, 0.4].map((part) => length * part).filter((part, i) => !i || part >= 0.3)

/** A one-shot walk to a fixed point in the wearer's frame at command time. `metres` when they said how far. */
export function walkRelative(
  order: Relative,
  walker: Walker,
  area: Area,
  viewer: Point,
  look: number,
  metres?: number
) {
  if (!area.bounds.length || (walker.solid && !area.bounds.every((poly) => inside(viewer, poly)))) {
    walker.stop('Check the walk area')
    return
  }
  const away = distance(viewer, walker.position)
  if (order === 'Back') {
    // Straight back from the visitor, as far as there is floor.
    const out = heading(viewer, walker.position)
    const goal = shorter(metres ?? 0.9)
      .map((length) => step(walker.position, out, length))
      .find((point) => clear(walker.position, point, area))
    if (!goal) walker.stop('No room to step back')
    else walker.command('Walk', goal, true)
    return
  }
  if (order === 'Come' && away <= beside) {
    walker.stop('Beside you')
    return
  }
  if (order === 'Closer') {
    const next = Math.max(closest, metres ? away - metres : Math.min(1.25, away - 0.6))
    if (away - next < 0.12) {
      walker.stop('As close as I can')
      return
    }
    const goal = step(viewer, heading(viewer, walker.position), next)
    if (!free(goal, area)) walker.stop('That spot is blocked')
    else walker.command('Walk', goal)
    return
  }
  if (order === 'Front') {
    // Talking distance along the line of sight, or as near to it as the furniture allows.
    const goal = [0, 0.3, -0.3, 0.6, -0.6]
      .flatMap((off) => [1.45, 1.2, 1.7].map((far) => step(viewer, look + off, far)))
      .find((point) => free(point, area))
    if (!goal) walker.stop('That spot is blocked')
    else if (distance(goal, walker.position) < 0.15) walker.stop('Arrived')
    else walker.command('Walk', goal)
    return
  }
  // Yaw π looks down -Z. A wearer's left is -X in that orientation.
  const ideal =
    order === 'Come'
      ? step(viewer, heading(viewer, walker.position), 1.25)
      : step(step(viewer, look, 1.74), look + ((order === 'Left' ? 1 : -1) * Math.PI) / 2, 1.43)
  // Compact Android XR bounded floors can be just three metres across.
  // Shorten only when clipped by a boundary. Never sidestep a blocked goal.
  const floor = { bounds: area.bounds, objects: [], circles: [] }
  const goal = [1, 0.85, 0.7, 0.6, 0.5]
    .map((scale) =>
      scale === 1 ? ideal : step(viewer, heading(viewer, ideal), distance(viewer, ideal) * scale)
    )
    .find((candidate) => distance(viewer, candidate) >= 1.05 && free(candidate, floor))
  if (!goal || !free(goal, area)) {
    walker.stop('That spot is blocked')
    return
  }
  // Use the usual router so new obstacles and wearer movements still interrupt.
  walker.command('Walk', goal)
}
