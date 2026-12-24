import {
  apart,
  around,
  clear,
  distance,
  free,
  heading,
  inside,
  step,
  waysFrom,
  type Area,
  type Point,
  type Walker
} from './navigation'

export type Relative = 'Come' | 'Closer' | 'Back' | 'Left' | 'Right' | 'Front'

/** Nearest an order may bring the avatar to a person, metres. */
export const closest = 0.98

/** "Come here" is done from this near, metres. */
export const beside = 1.26

/** Where to look when something stands on the best place: a little to one side of it, or to the other, radians. */
const fan = [0, 0.3, -0.3, 0.6, -0.6]
/** Beside the visitor, for somebody who comes round a desk. */
const sides = [1, -1, 1.4, -1.4]

/** As far as asked, or as much of it as there is room for, but never so little that nothing seems to happen. */
export const shorter = (length: number) =>
  Array.from({ length: Math.max(1, Math.floor((length - 0.3) / 0.15 + 1.001)) }, (_, i) => length - i * 0.15)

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
  // The other side of a wall is not beside anybody.
  const walled = (spot: Point) => walker.solid && apart(spot, viewer, area)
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
  if (order === 'Come' && away <= beside && !walled(walker.position)) {
    walker.stop('Beside you')
    return
  }
  // The places that would do, the best first: so far from the visitor, one way or some way off it.
  const places = (way: number, lengths: readonly number[], offs: readonly number[]) =>
    offs.flatMap((off) => lengths.map((length) => step(viewer, way + off, length)))
  const mine = heading(viewer, walker.position)
  /**
   * So near to the visitor, on the avatar's own side of them. With a desk between the two it comes round it, or up to
   * it when there is no way round. In front of a camera it is the other way about: beside one is out of the picture.
   */
  const near = (lengths: readonly number[]) => {
    const short = [1.45, 1.7, 2, 2.3, 2.6].filter((far) => far > lengths[0] && far < away - 0.3)
    const [round, upTo] = [places(mine, lengths, sides), places(mine, short, fan)]
    return [...places(mine, lengths, fan), ...(walker.solid ? [...round, ...upTo] : [...upTo, ...round])]
  }
  let spots: Point[]
  if (order === 'Closer') {
    const next = Math.max(closest, metres ? away - metres : Math.min(1.25, away - 0.6))
    if (away - next < 0.12) {
      walker.stop('As close as I can')
      return
    }
    spots = near([next])
  } else if (order === 'Come') spots = near([1.25, 1.45, 1.06])
  // Talking distance along the line of sight.
  else if (order === 'Front') spots = places(look, [1.45, 1.2, 1.7], fan)
  else {
    // In view, but well to one side. Yaw π looks down -Z, and a wearer's left is -X in that orientation.
    const side = order === 'Left' ? 1 : -1
    const best = step(step(viewer, look, 1.74), look + (side * Math.PI) / 2, 1.43)
    const far = distance(viewer, best)
    // A floor marked for Android XR can be just three metres across, so nearer places count as well.
    spots = places(
      heading(viewer, best),
      [1, 0.85, 0.7, 0.6, 0.5].map((part) => far * part),
      // Any further round to the front would not be to one side any more.
      [0, 0.3, -0.3, 0.6].map((off) => off * side)
    )
  }
  const open = spots.filter((spot) => free(spot, area) && !walled(spot))
  const to = waysFrom(walker.position, walker.solid ? around(area, viewer, walker.position) : area)
  // With no way to any of them the walk says so itself, once it has stepped off a spot that is not free just now.
  const goal = open.find((spot) => to(spot).length) ?? open[0]
  if (!goal) walker.stop('That spot is blocked')
  else if (distance(goal, walker.position) < 0.12) walker.stop('Arrived')
  // The usual router takes it from here, so new obstacles and the visitor's own steps still count.
  else walker.command('Walk', goal)
}
