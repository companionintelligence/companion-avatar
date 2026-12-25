import { ConversationMachine } from '@ci-avatar/engine'
import { describe, expect, it } from 'vitest'

import { AT_REST, turnEvents, type TurnReading } from './turnEvents'

/** Runs readings through the real machine, and returns the state after each. */
const statesOf = (...readings: Array<Partial<TurnReading>>) => {
  const machine = new ConversationMachine()
  let was = AT_REST
  const states = readings.map((reading) => {
    const now = { ...AT_REST, turn: was.turn, ...reading }
    for (const event of turnEvents(was, now)) machine.send(event)
    was = now
    return machine.current
  })
  return { states, ignored: machine.snapshot.ignored }
}

const heard = { speaking: true, queued: true }

describe('turnEvents', () => {
  it('ends a turn whose reply made no sound', () => {
    expect(statesOf({ thinking: true, turn: 1 }, { thinking: true }, {})).toEqual({
      states: ['thinking', 'thinking', 'idle'],
      ignored: 0
    })
  })

  it('does not end a turn in the gap between two sentences of a slow reply', () => {
    expect(
      statesOf({ thinking: true, turn: 1 }, { thinking: true, ...heard }, { thinking: true }, { thinking: true, ...heard }, heard, {})
    ).toEqual({ states: ['thinking', 'speaking', 'speaking', 'speaking', 'speaking', 'idle'], ignored: 0 })
  })

  it('waits for a slow voice: a finished reply that is not heard yet is still under way', () => {
    expect(statesOf({ thinking: true, turn: 1 }, { queued: true }, { queued: true }, heard, {})).toEqual({
      states: ['thinking', 'thinking', 'thinking', 'speaking', 'idle'],
      ignored: 0
    })
  })

  it('starts the next turn when a message cuts a finished reply off', () => {
    expect(statesOf({ thinking: true, turn: 1 }, heard, { thinking: true, turn: 2 }, heard, {})).toEqual({
      states: ['thinking', 'speaking', 'thinking', 'speaking', 'idle'],
      ignored: 0
    })
  })

  it('starts the next turn when a message cuts a reply off that was still arriving', () => {
    expect(statesOf({ thinking: true, turn: 1 }, { thinking: true, ...heard }, { thinking: true, turn: 2 }, {})).toEqual({
      states: ['thinking', 'speaking', 'thinking', 'idle'],
      ignored: 0
    })
  })

  it('shows speech that comes with no word from the model, such as a notice', () => {
    expect(statesOf(heard, {}, { queued: true }, heard, {})).toEqual({
      states: ['speaking', 'idle', 'thinking', 'speaking', 'idle'],
      ignored: 0
    })
  })

  it('ends the turn at once on Stop', () => {
    expect(statesOf({ thinking: true, turn: 1 }, { thinking: true, ...heard }, {}).states).toEqual(['thinking', 'speaking', 'idle'])
  })

  it('opens and closes the microphone at rest', () => {
    expect(statesOf({ listening: true }, {})).toEqual({ states: ['listening', 'idle'], ignored: 0 })
  })

  it('goes back to listening after a reply when the microphone was left on', () => {
    const on = { listening: true }
    expect(statesOf(on, { ...on, thinking: true, turn: 1 }, { ...on, ...heard }, on, {})).toEqual({
      states: ['listening', 'thinking', 'speaking', 'listening', 'idle'],
      ignored: 0
    })
  })

  it('listens after a reply during which the microphone was turned on', () => {
    expect(statesOf({ thinking: true, turn: 1 }, heard, { ...heard, listening: true }, { listening: true })).toEqual({
      states: ['thinking', 'speaking', 'speaking', 'listening'],
      ignored: 0
    })
  })

  it('rests after a reply during which the microphone was turned off', () => {
    expect(statesOf({ listening: true }, { listening: true, thinking: true, turn: 1 }, { listening: true, ...heard }, {})).toEqual({
      states: ['listening', 'thinking', 'speaking', 'idle'],
      ignored: 0
    })
  })
})
