import { expect, test } from 'vitest'
import { gripStops, inputHint, pointerMissing } from './inputs'

const pad: Parameters<typeof inputHint>[0] = {
  targetRayMode: 'tracked-pointer',
  profiles: ['generic-trigger-squeeze'],
  hand: undefined
}
const hand = { ...pad, profiles: ['generic-hand-select-grasp'] }
test('pinch with or without exposed hand joints has a single primary action', () => {
  for (const source of [hand, { ...hand, profiles: [], hand: {} as XRHand }]) {
    expect(inputHint(source)).toBe('Point and pinch')
    expect(gripStops(source, true, true)).toBe(false)
  }
})
test('grip is an explicit controller shortcut only when placed and tracking', () => {
  expect(gripStops(pad, true, true)).toBe(true)
  expect(gripStops(pad, false, true)).toBe(false)
  expect(gripStops(pad, true, false)).toBe(false)
  expect(gripStops({ ...pad, targetRayMode: 'gaze' }, true, true)).toBe(false)
  expect(inputHint({ ...pad, targetRayMode: 'screen' })).toBe('Aim and select')
})
test('a headset without a ray gets a word of help, and a phone waits for a finger', () => {
  expect(pointerMissing(undefined, 9000, 'world-space')).toBe(false)
  expect(pointerMissing(1000, 2000, 'world-space')).toBe(false)
  expect(pointerMissing(1000, 9000, 'world-space')).toBe(true)
  expect(pointerMissing(1000, 9000, undefined)).toBe(true)
  expect(pointerMissing(1000, 9000, 'screen-space')).toBe(false)
})
