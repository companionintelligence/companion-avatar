import type { Sticks } from './visitor'

type Source = Pick<XRInputSource, 'handedness' | 'gamepad'>

/** The two thumbsticks, as far as there are any: the left to go, the right to turn. */
export function sticksOf(sources: Iterable<Source>): Sticks {
  const sticks: Sticks = { right: 0, forward: 0, turn: 0 }
  for (const { handedness, gamepad } of sources) {
    const [, , x = 0, y = 0] = gamepad?.axes ?? []
    if (handedness === 'left') Object.assign(sticks, { right: x, forward: 0 - y })
    if (handedness === 'right') sticks.turn = x
  }
  return sticks
}

/** Whether one of the lettered buttons beside a stick is down. */
export function lettered(sources: Iterable<Source>): boolean {
  for (const { gamepad } of sources)
    if (gamepad?.buttons[4]?.pressed || gamepad?.buttons[5]?.pressed) return true
  return false
}
