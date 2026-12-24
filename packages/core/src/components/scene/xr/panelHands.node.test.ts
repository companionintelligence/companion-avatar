import { expect, test } from 'vitest'
import { PanelHands } from './panelHands'

test('a ray presses with down and up on one button, and takes a slip back by sliding off', () => {
  const hands = new PanelHands()
  expect(hands.move(1, 'come')).toBe(true)
  expect(hands.move(1, 'come')).toBe(false)
  expect(hands.lit).toBe('come')
  expect(hands.holding).toBe(false)
  expect(hands.press(1, 'come', false, 0)).toBeUndefined()
  expect(hands.down).toBe(true)
  expect(hands.holding).toBe(true)
  expect(hands.release(1, 'come', false)).toBe('come')
  expect(hands.holding).toBe(false)
  hands.press(1, 'come', false, 900)
  hands.move(1, 'follow')
  expect(hands.release(1, 'follow', false)).toBeUndefined()
  // And a press that began somewhere else is not one on the panel.
  expect(hands.release(1, 'follow', false)).toBeUndefined()
})

test('a finger presses as it lands, once', () => {
  const hands = new PanelHands()
  expect(hands.press(7, 'wave', true, 1000)).toBe('wave')
  expect(hands.release(7, 'wave', true)).toBeUndefined()
  expect(hands.press(7, 'wave', true, 1200)).toBeUndefined()
  expect(hands.press(7, 'wave', true, 1700)).toBe('wave')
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
