import { describe, expect, test } from 'vitest'
import { hintFor } from './hints'

const calm = { name: 'Maya', phone: false, free: true, waiting: false }

describe('the line that tells the visitor what to do', () => {
  test('is empty while all is well, and asks before a cut walk goes on', () => {
    expect(hintFor('here', calm)).toBe('')
    expect(hintFor('off', calm)).toBe('')
    expect(hintFor('here', { ...calm, waiting: true })).toBe('Maya has stopped. Keep going?')
    expect(hintFor('here', { ...calm, name: undefined, waiting: true })).toBe(
      'The avatar has stopped. Keep going?'
    )
  })

  test('says how to choose a place, in the words for what is in the visitor’s hand', () => {
    expect(hintFor('placing', calm)).toBe('Point at the floor where Maya should stand, then select.')
    expect(hintFor('placing', { ...calm, phone: true })).toBe(
      'Aim at the floor where Maya should stand, then tap.'
    )
    expect(hintFor('placing', { ...calm, free: false })).toMatch('no room there')
  })

  test('has a way out for somebody in the middle of a small room, where every spot is too near', () => {
    expect(hintFor('placing', { ...calm, free: false })).toMatch('step back')
  })

  test('does not blame the tracking for the device’s own menu', () => {
    expect(hintFor('lost', { ...calm, covered: true })).toMatch(/^Paused while your headset’s menu/)
    expect(hintFor('here', { ...calm, covered: false })).toBe('')
  })

  test('says what has lost its place, before anything else', () => {
    expect(hintFor('lost', { ...calm, waiting: true })).toMatch(/^Your headset has lost its place/)
    expect(hintFor('lost', { ...calm, phone: true })).toMatch(/^Your phone has lost its place/)
    expect(hintFor('looking', { ...calm, phone: true })).toMatch('aim it at the floor')
  })
})
