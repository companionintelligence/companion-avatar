import type { BoneOffsets } from './boneOffsets'

// These channels are in the actor's rest frame. The mixer restores its own
// clips before the next tick, so gestures cannot accumulate on a held pose.
export function presenterPose(base: BoneOffsets, seconds: number, weight: number): BoneOffsets {
  const result = { ...base }
  const turn = Math.sin(seconds * 1.24)
  const beat = Math.sin(seconds * 2.2)
  const blend = (amount: number) => {
    const t = Math.max(0, Math.min(1, amount))
    return weight * t * t * (3 - 2 * t)
  }
  const add = (name: string, x: number, y: number, z: number) => {
    const old = base[name] ?? { x: 0, y: 0, z: 0 }
    const rad = Math.PI / 180
    result[name] = { x: old.x + x * rad, y: old.y + y * rad, z: old.z + z * rad }
  }
  add('Spine', 0, -6, 0.9)
  add('Spine2', 0, -3 + 4 * turn * weight, 0.9 * turn)
  add('Head', 0.9 * beat, 7, -0.8)
  // One hand presents while the other is resting. The brief crossover
  // gives a pause between beats instead of waving both hands at once.
  for (const side of [-1, 1]) {
    const arm = side === 1 ? 'Left' : 'Right'
    const lift = blend(side * turn + 0.1)
    add(arm + 'Shoulder', -2 * lift, 0, 2 * side * lift)
    add(arm + 'Arm', -3 - 19 * lift, 0, side * (2 + 16 * lift))
    add(arm + 'ForeArm', -6 - (59 + 6 * beat) * lift, -side * 12 * lift, -side * 9 * lift)
    add(arm + 'Hand', -8 * lift, -side * 24 * lift, side * 7 * lift)
  }
  return result
}
