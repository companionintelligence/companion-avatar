import { ConversationMachine, toDisplayStatus } from '@ci-avatar/engine'
import { describe, expect, it } from 'vitest'

import { tellMachine, type Sensed } from './conversationSensor'

const quiet: Sensed = { speaking: false, asked: false, coming: false, listening: false }
const asked = { asked: true, coming: true }

/** What the status is after each of these moments. */
function follow(...moments: Partial<Sensed>[]): string[] {
  const machine = new ConversationMachine()
  return moments.map((moment) => {
    tellMachine(machine, { ...quiet, ...moment })
    return toDisplayStatus(machine.current)
  })
}

describe('what the page tells the conversation machine', () => {
  it.each<[string, Partial<Sensed>[], string[]]>([
    [
      'the microphone is opened while the avatar speaks',
      [asked, { speaking: true }, { speaking: true, listening: true }, { listening: true }, {}],
      ['thinking', 'speaking', 'speaking', 'listening', 'idle']
    ],
    [
      'the microphone is closed while the avatar speaks',
      [{ listening: true }, { ...asked, listening: true }, { speaking: true, listening: true }, { speaking: true }, {}],
      ['listening', 'thinking', 'speaking', 'speaking', 'idle']
    ],
    [
      'the avatar is stopped while it thinks',
      [{ listening: true }, { ...asked, listening: true }, { listening: true }],
      ['listening', 'thinking', 'listening']
    ],
    [
      'something else is asked while the avatar speaks',
      [{ speaking: true, coming: true, listening: true }, { ...asked, listening: true }, { speaking: true }],
      ['speaking', 'thinking', 'speaking']
    ],
    [
      'the avatar pauses before the rest of its answer, with the microphone open',
      [{ speaking: true, coming: true, listening: true }, { coming: true, listening: true }, { speaking: true }],
      ['speaking', 'idle', 'speaking']
    ],
    ['an answer has no sound', [asked, { coming: true }, {}], ['thinking', 'thinking', 'idle']]
  ])('follows when %s', (_, moments, statuses) => {
    expect(follow(...moments)).toEqual(statuses)
  })

  it('is right from every state, whatever has happened, and tells nothing that the machine drops', () => {
    const states = {
      idle: [],
      listening: ['MIC_OPENED'],
      thinking: ['USER_SUBMITTED'],
      speaking: ['USER_SUBMITTED', 'AUDIO_STARTED']
    } as const
    const either = [false, true]
    for (const [state, events] of Object.entries(states))
      for (const speaking of either)
        for (const asked of either)
          for (const coming of either)
            for (const listening of either) {
              const machine = new ConversationMachine()
              events.forEach((event) => machine.send(event))
              const now = { speaking, asked, coming, listening }
              tellMachine(machine, now)
              const waits = asked || (coming && state === 'thinking')
              const hears = listening && (!coming || state === 'listening')
              const right = speaking ? 'speaking' : waits ? 'thinking' : hears ? 'listening' : 'idle'
              expect([state, now, machine.snapshot]).toMatchObject([state, now, { state: right, ignored: 0 }])
            }
  })
})
