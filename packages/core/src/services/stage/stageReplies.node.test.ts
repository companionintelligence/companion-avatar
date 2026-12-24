import { afterEach, expect, test } from 'vitest'
import type { Action } from '@ci-avatar/engine/walk'
import {
  ACKNOWLEDGEMENTS,
  GLOWS,
  REFUSALS,
  SECRETS,
  acknowledge,
  helpLine,
  movementSentences,
  refuse,
  secret,
  sentencesOf
} from './stageReplies'
import { setStageStatus, sight } from './stageService'

const spoken = (...actions: Action[]) => acknowledge(actions)

afterEach(() => {
  setStageStatus({ seated: false, away: false })
  sight.visitor = { x: 0, y: 1.6, z: 1.8 }
})

test('an order is answered in words, and never twice running in the same ones', () => {
  for (const [order, lines] of Object.entries(ACKNOWLEDGEMENTS)) {
    const action = { do: order, side: 'left', pace: 'faster', what: 'stove' } as unknown as Action
    setStageStatus({ seated: order !== 'sit', away: true })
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
  // The line about a thing comes when it starts, a walk later.
  for (const on of [true, false])
    expect(ACKNOWLEDGEMENTS.use).toContain(spoken({ do: 'use', what: 'stove', on }))
})

test('an orb says that it has no arms and no face, and keeps its secrets like anybody else', () => {
  const orb = (...actions: Action[]) => acknowledge(actions, true)
  for (const order of [
    { do: 'perform', move: 'wave' },
    { do: 'feel', feeling: 'sad' },
    { do: 'hand', way: 'five' }
  ] as const)
    expect(GLOWS).toContain(orb(order))
  expect(orb({ do: 'perform', move: 'whisper' })).toBeUndefined()
  expect(ACKNOWLEDGEMENTS.follow).toContain(orb({ do: 'perform', move: 'wave' }, { do: 'follow' }))
  expect(orb({ do: 'stop' })).toBeUndefined()
})

test('what is done already is not said to begin', () => {
  const starts = ['Coming.', 'On my way.', 'Up I get.', 'Good idea.', 'Back to where we started.']
  const begins = (order: Action, seated: boolean, metres = 1.8) => {
    setStageStatus({ seated, away: seated })
    sight.visitor = { x: 0, y: 1.6, z: metres }
    const lines = [spoken(order)!, spoken(order)!]
    expect(movementSentences()).toEqual(expect.arrayContaining(lines))
    return lines.some((line) => starts.includes(line))
  }
  expect([true, false].map((seated) => begins({ do: 'stand' }, seated))).toEqual([true, false])
  expect([true, false].map((seated) => begins({ do: 'home' }, seated))).toEqual([true, false])
  expect([true, false].map((seated) => begins({ do: 'sit' }, seated))).toEqual([false, true])
  expect(begins({ do: 'sit', on: 'bench' }, true)).toBe(true)
  expect([2, 1].map((metres) => begins({ do: 'come' }, false, metres))).toEqual([true, false])
  // From a chair it has to get up first.
  expect(begins({ do: 'come' }, true, 1)).toBe(true)
})

test('of several orders the first that moves the avatar is answered', () => {
  expect(ACKNOWLEDGEMENTS.come).toContain(spoken({ do: 'stay' }, { do: 'come' }))
  expect(ACKNOWLEDGEMENTS.follow).toContain(spoken({ do: 'stand' }, { do: 'follow' }))
  expect(ACKNOWLEDGEMENTS.come).toContain(spoken({ do: 'come' }, { do: 'stay' }))
  expect(ACKNOWLEDGEMENTS.stay).toContain(spoken({ do: 'stay' }, { do: 'perform', move: 'wave' }))
})

test('a thing that is shown first speaks for itself, and one that is shown later does not', () => {
  const light = { do: 'use', what: 'stove', on: true } as const
  const show = { do: 'show', what: 'stove' } as const
  expect(ACKNOWLEDGEMENTS.use).toContain(spoken(light, show))
  expect(ACKNOWLEDGEMENTS.use).toContain(spoken(light, { do: 'sit' }))
  for (const orders of [
    [show, light],
    [{ do: 'stay' } as const, show],
    [{ do: 'tour', stops: 1 } as const, light]
  ])
    expect(spoken(...orders)).toBeUndefined()
})

test('a secret is another one each time, and leaves the order before it its own answer', () => {
  expect(new Set([secret(), secret()])).toEqual(new Set(SECRETS))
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
  // A name keeps its capitals in the middle of a sentence.
  const lab = helpLine({ things: [thing('Tape unit'), thing('RAMAC 305'), thing('Xerox Alto')], seats: [] })
  expect(lab).toContain('the tape unit, the RAMAC 305 or the Xerox Alto.')
  const bare = helpLine({ things: [], seats: [] })
  expect(bare).not.toContain('seat')
  expect(bare).not.toContain('I could')
  expect(bare).toContain('any clear spot you choose')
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
