import { expect, test } from 'vitest'
import type { Action } from '@ci-avatar/engine/walk'
import {
  ACKNOWLEDGEMENTS,
  REFUSALS,
  SECRETS,
  acknowledge,
  helpLine,
  movementSentences,
  refuse,
  sentencesOf
} from './stageReplies'

const spoken = (...actions: Action[]) => acknowledge(actions)

test('an order is answered in words, and never twice running in the same ones', () => {
  for (const [order, lines] of Object.entries(ACKNOWLEDGEMENTS)) {
    const action = { do: order, side: 'left', pace: 'faster', what: 'stove' } as unknown as Action
    const [first, second] = [spoken(action), spoken(action)]
    expect(lines, order).toContain(first)
    expect(lines, order).toContain(second)
    expect(first, order).not.toBe(second)
  }
})

test('what can be seen, or has a line of its own, is not announced', () => {
  expect(spoken({ do: 'stop' })).toBeUndefined()
  expect(spoken({ do: 'perform', move: 'wave' })).toBeUndefined()
  expect(spoken({ do: 'show', what: 'stove' })).toBeUndefined()
  expect(spoken({ do: 'help' })).toBeUndefined()
  expect(spoken({ do: 'use', what: 'stove', on: true })).toBeUndefined()
  expect(ACKNOWLEDGEMENTS.use).toContain(spoken({ do: 'use', what: 'stove', on: false }))
})

test('a secret is told in words, unless another order has something to say', () => {
  expect(SECRETS).toContain(spoken({ do: 'perform', move: 'whisper' }))
  expect(ACKNOWLEDGEMENTS.come).toContain(spoken({ do: 'come' }, { do: 'perform', move: 'whisper' }))
  expect(movementSentences()).toEqual(expect.arrayContaining([...SECRETS]))
})

test('every trouble has an answer', () => {
  for (const trouble of Object.keys(REFUSALS) as (keyof typeof REFUSALS)[])
    expect(REFUSALS[trouble]).toContain(refuse(trouble))
})

test('the help names what is really here', () => {
  const thing = (label: string, on?: string) => ({
    id: label,
    label,
    words: [label],
    at: [0, 1, 0] as const,
    use: on ? { on, off: 'Stop it', line: 'Now, then.' } : undefined
  })
  const seat = { id: 'chair', label: 'Chair', words: ['chair'], x: 1, z: 1, yaw: 0, height: 0.47 }
  const things = [thing('Stove', 'Light the stove'), thing('Window'), thing('Radio', 'Play the radio'), thing('Clock')]
  const full = helpLine({ things, seats: [seat] })
  expect(full).toContain('have a seat')
  expect(full).toContain('I can show you the stove, the window or the radio.')
  expect(full).toContain('I could light the stove or play the radio, too.')
  const bare = helpLine({ things: [], seats: [] })
  expect(bare).not.toContain('seat')
  expect(bare).not.toContain('I could')
  expect(bare).toContain('any clear spot you tap')
})

test('a line is cut where the voice stops, with its closing quote', () => {
  expect(sentencesOf('Coming. Mind the step!')).toEqual(['Coming.', 'Mind the step!'])
  expect(sentencesOf('“Really?” Yes.')).toEqual(['“Really?”', 'Yes.'])
  expect(sentencesOf('Well... maybe')).toEqual(['Well...', 'maybe'])
  expect(sentencesOf('  ')).toEqual([])
})

test('the sentences for the recordings are whole, short and listed once', () => {
  const all = movementSentences()
  expect(new Set(all).size).toBe(all.length)
  for (const sentence of all) {
    expect(sentence).toMatch(/^[A-Z][^.!?]*[.!?]$/)
    expect(sentence.length, sentence).toBeLessThan(60)
  }
})
