import { expect, test } from 'vitest'
import { PanelHands } from './panelHands'

test('a ray presses with down and up on one button, and takes a slip back by sliding off', () => {
  const hands = new PanelHands()
  expect(hands.move(1, 'come')).toBe(true)
  expect(hands.move(1, 'come')).toBe(false)
  expect(hands.lit).toBe('come')
  expect(hands.holding).toBe(false)
  hands.press(1, 'come')
  expect(hands.down).toBe(true)
  expect(hands.holding).toBe(true)
  expect(hands.release(1, 'come')).toBe('come')
  expect(hands.holding).toBe(false)
  hands.press(1, 'come')
  hands.move(1, 'follow')
  expect(hands.release(1, 'follow')).toBeUndefined()
  // And a press that began somewhere else is not one on the panel.
  expect(hands.release(1, 'follow')).toBeUndefined()
})

test('a finger presses as it lands, once', () => {
  const hands = new PanelHands()
  expect(hands.tap(7, 'wave', 1000)).toBe('wave')
  expect(hands.down).toBe(true)
  expect(hands.tap(7, 'wave', 1200)).toBeUndefined()
  expect(hands.tap(7, 'wave', 1700)).toBe('wave')
  expect(hands.tap(7, undefined, 2700)).toBeUndefined()
})

test('a finger lands each time it comes, also when the ray of its hand took over in between', () => {
  const hands = new PanelHands()
  expect([0.09, 0.05, 0.02, 0.005, 0.01].map((far) => hands.lands(7, far))).toEqual([
    false,
    false,
    true,
    false,
    false
  ])
  hands.tap(7, 'wave', 1000)
  expect(hands.holding).toBe(true)
  expect(hands.lands(7, 0.04)).toBe(false)
  expect(hands.holding).toBe(false)
  expect(hands.lands(7, 0.02)).toBe(true)
  hands.leave(7)
  expect(hands.lands(7, 0.02)).toBe(true)
})

test('two hands light up what the last one came to, without flickering between them', () => {
  const hands = new PanelHands()
  hands.move(1, 'come')
  hands.move(2, 'wave')
  for (let frame = 0; frame < 3; frame++) {
    expect(hands.move(1, 'come')).toBe(false)
    expect(hands.move(2, 'wave')).toBe(false)
    expect(hands.lit).toBe('wave')
  }
  hands.leave(2)
  expect(hands.lit).toBe('come')
  expect(hands.busy).toBe(true)
  hands.leave(1)
  expect(hands.lit).toBeUndefined()
  expect(hands.busy).toBe(false)
})
