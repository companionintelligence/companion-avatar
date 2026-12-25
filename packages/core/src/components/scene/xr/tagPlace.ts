import { delta, distance, heading, type Point, type Thing } from '@ci-avatar/engine/walk'

type Spot = Point & { y: number }
/** A plate with a name on it, millimetres. */
type Plate = { width: number; height: number }

/** A face with its hair, from the middle: half its width and half its height, and a little air, metres. */
const [cheek, brow] = [0.13, 0.17]
/** How much higher the middle of a face is than the joint of the head. */
const nose = 0.05

/**
 * Where a thing's name hangs, for eyes here and an avatar whose head is there, and how many times bigger than
 * for eyes a metre away: over the thing, and in front of the wall that the thing hangs on. A thing behind the
 * avatar has its name over the avatar's head, never over its face.
 */
export function hangTag(
  { at, size = [0.3, 0.3, 0.3] }: Pick<Thing, 'at' | 'size'>,
  plate: Plate,
  eyes: Spot,
  head: Spot
) {
  const [wide, high, deep] = size
  const [dx, dz] = [eyes.x - at[0], eyes.z - at[2]]
  const far = Math.hypot(dx, dz) || 1
  const out = Math.min(far - 0.4, Math.max(wide, deep) / 2)
  const scale = far - out
  const tag = { x: at[0] + (dx / far) * out, y: at[1] + high / 2, z: at[2] + (dz / far) * out }
  tag.y += (0.6 * plate.height * scale) / 1000 + 0.05

  // Side by side and one above the other as the eyes see them, metres at a metre away.
  const near = distance(eyes, head) || 1
  const aside = Math.abs(delta(heading(eyes, tag), heading(eyes, head)))
  const rise = (tag.y - eyes.y) / scale - (head.y + nose - eyes.y) / near
  const clear = plate.height / 2000 + brow / near
  if (aside < plate.width / 2000 + cheek / near && Math.abs(rise) < clear) tag.y += (clear - rise) * scale
  return { ...tag, scale }
}
