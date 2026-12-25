import { distance, free, heading, inside, step, type Area, type Point, type Walker } from './navigation'

/** A one-shot walk to a fixed point in the wearer's frame at command time. */
export function walkRelative(
  order: 'Come' | 'Left' | 'Right',
  walker: Walker,
  area: Area,
  viewer: Point,
  look: number
) {
  if (!area.bounds.length || !area.bounds.every((poly) => inside(viewer, poly))) {
    walker.stop('Check the walk area')
    return
  }
  if (order === 'Come' && distance(viewer, walker.position) <= 1.26) {
    walker.stop('Beside you')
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
    .map((scale) => (scale === 1 ? ideal : step(viewer, heading(viewer, ideal), distance(viewer, ideal) * scale)))
    .find((candidate) => distance(viewer, candidate) >= 1.05 && free(candidate, floor))
  if (!goal || !free(goal, area)) {
    walker.stop('That spot is blocked')
    return
  }
  // Use the usual router so new obstacles and wearer movements still interrupt.
  walker.command('Walk', goal)
}
