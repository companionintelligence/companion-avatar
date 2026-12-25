/** Turns of the head that no clip can make, because the clips leave the head to the gaze. */
export type HeadMove = 'nod' | 'shake'

const beats = { nod: 3, shake: 2.5 }
const seconds = { nod: 1.5, shake: 1.5 }
const reach = { nod: 0.2, shake: 0.3 }

export const isHeadMove = (move: string): move is HeadMove => move === 'nod' || move === 'shake'

/**
 * How far the head is turned at a moment, radians in the avatar's own frame: `x` tips it down, `y` turns
 * it to its left. Undefined once the move is over. The first beat is the largest, as people do it.
 */
export function headMove(move: HeadMove, time: number): { x: number; y: number } | undefined {
  const share = time / seconds[move]
  if (share < 0 || share >= 1) return undefined
  const turn = Math.sin(share * beats[move] * 2 * Math.PI) * reach[move] * Math.sin(share * Math.PI) ** 0.6
  const eased = turn * (1 - 0.45 * share)
  // A nod dips and comes back up. It never tips the head far back.
  return move === 'nod' ? { x: Math.max(eased, eased * 0.3), y: 0 } : { x: 0.03, y: eased }
}
