import { describe, expect, it } from 'vitest'

import { chatHidesFace } from './chatHidesFace'

describe('chatHidesFace', () => {
  it.each([
    ['an iPhone 17 Pro in Safari', 402, 411, 0],
    ['an iPhone 17 Pro in the app', 402, 505, 62],
    // Larger phones leave more rows, and their clock takes the difference.
    ['an iPhone 17 Pro Max in the app', 440, 577, 62],
    ['an Android phone', 412, 520, 0],
    ['a tall Android phone in the app', 412, 595, 40]
  ])('is so beside the keyboard of %s', (_, width, height, clock) => {
    expect(chatHidesFace({ width, height, clock })).toBe(true)
  })

  it.each([
    ['an iPhone 17 Pro in Safari', 402, 714, 0],
    ['an iPhone 17 Pro in the app', 402, 874, 62],
    ['an iPhone SE in the app', 375, 667, 20],
    ['a small Android phone in the app', 360, 640, 24]
  ])('is not so on the whole page of %s', (_, width, height, clock) => {
    expect(chatHidesFace({ width, height, clock })).toBe(false)
  })

  it('is for a phone held upright', () => {
    expect(chatHidesFace({ width: 744, height: 500, clock: 0 })).toBe(false)
    expect(chatHidesFace({ width: 874, height: 402, clock: 0 })).toBe(false)
  })

  it('leaves the words to the chat where there is no room for a caption', () => {
    expect(chatHidesFace({ width: 360, height: 300, clock: 0 })).toBe(false)
  })
})
