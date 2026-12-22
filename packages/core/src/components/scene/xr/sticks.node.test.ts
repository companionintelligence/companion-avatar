import { expect, test } from 'vitest'
import { lettered, sticksOf } from './sticks'

const hand = (handedness: XRHandedness, axes: number[], down?: number) =>
  ({
    handedness,
    gamepad: { axes, buttons: Array.from({ length: 6 }, (_, i) => ({ pressed: i === down })) }
  }) as unknown as XRInputSource

test('the left stick goes and the right one turns, and forward is away from the visitor', () => {
  expect(sticksOf([hand('left', [0, 0, 0.5, -1]), hand('right', [0, 0, -0.8, 0.3])])).toEqual({
    right: 0.5,
    forward: 1,
    turn: -0.8
  })
})

test('hands, and controllers without sticks, ask for nothing', () => {
  const nothing = { right: 0, forward: 0, turn: 0 }
  expect(sticksOf([])).toEqual(nothing)
  expect(sticksOf([{ handedness: 'left' } as XRInputSource, hand('right', [0.4, 0.2])])).toEqual(nothing)
})

test('A, B, X and Y are the lettered buttons, and the trigger is not', () => {
  expect(lettered([hand('left', [], 0), hand('right', [], 1)])).toBe(false)
  expect(lettered([hand('left', []), hand('right', [], 4)])).toBe(true)
  expect(lettered([hand('left', [], 5)])).toBe(true)
})
