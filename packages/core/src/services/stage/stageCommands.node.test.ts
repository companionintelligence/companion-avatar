import { describe, expect, it } from 'vitest'
import { Director, hear, inSentence } from '@ci-avatar/engine/walk'

import { SCENES } from '../../components/scene/environment/scenes'
import { commandsFor } from './stageCommands'
import { acknowledge, helpLine, movementSentences, sentencesOf } from './stageReplies'

const states = [
  { seated: false, following: false, away: false, paused: false, using: [] },
  { seated: true, following: false, away: true, paused: true, using: [] },
  { seated: false, following: true, away: true, paused: false, using: [] }
]
describe('the buttons', () => {
  it.each(SCENES.map((scene) => [scene.label, scene.stage] as const))(
    '%s: saying what a button says does what the button does',
    (_, stage) => {
      const vocabulary = { ...new Director(stage).vocabulary(), paused: true }
      const on = { ...states[0], using: stage.things.map(({ id }) => id) }
      for (const state of [...states, on])
        for (const command of Object.values(commandsFor(stage, state)).flat())
          expect({ say: command.say, ...hear(command.say, vocabulary) }).toEqual({
            say: command.say,
            actions: command.actions,
            question: ''
          })
    }
  )

  it('offer the way out of a state in place of the way in', () => {
    const { stage } = SCENES[0]
    const seat = { id: 'stool', label: 'Stool', words: ['stool'], at: { x: 0, z: 1 }, yaw: 0 }
    const ids = (state: (typeof states)[number]) =>
      commandsFor({ things: stage.things, seats: [seat] as never }, state).walk.map(({ id }) => id)
    expect(ids(states[0])).toEqual(expect.arrayContaining(['follow', 'sit']))
    expect(ids(states[0])).not.toEqual(expect.arrayContaining(['home']))
    expect(ids(states[1])).toEqual(expect.arrayContaining(['stand', 'home', 'resume']))
    expect(ids(states[2])).not.toContain('resume')
    expect(ids(states[1])).not.toContain('sit')
    expect(ids(states[2])).toContain('stay')
    expect(ids(states[2])).not.toContain('follow')
  })

  it('are few words, and never the same words twice', () => {
    for (const scene of SCENES) {
      const all = Object.values(commandsFor(scene.stage, states[1])).flat()
      expect(new Set(all.map(({ label }) => label)).size).toBe(all.length)
      expect(new Set(all.map(({ id }) => id)).size).toBe(all.length)
      for (const { label } of all) expect(label.split(' ').length, label).toBeLessThanOrEqual(3)
    }
  })
})

describe('what the avatar says about moving', () => {
  it('says something as a walk starts, and nothing for a stop or a gesture', () => {
    const { stage } = SCENES[0]
    const [{ label }] = stage.things
    for (const order of [
      'Walk forward',
      'Go three metres to the left',
      'Come closer',
      'Follow me',
      'Go over there',
      `Go to the ${label}`,
      `Touch the ${label}`,
      'Wait five seconds, then wave'
    ])
      expect(acknowledge(hear(order, new Director(stage).vocabulary()).actions), order).toMatch(/[.!?]$/)
    for (const order of ['Stop', 'Give me a wave', 'Turn around', 'Dance for me', 'Smile', 'Look up'])
      expect(acknowledge(hear(order, {}).actions), order).toBeUndefined()
  })

  it('leads into a tour, and lets one more thing speak for itself', () => {
    expect(acknowledge([{ do: 'tour' }])).toMatch(/[.!?]$/)
    expect(acknowledge([{ do: 'tour', stops: 1 }])).toBeUndefined()
  })

  it('never says the same line twice running', () => {
    const [first, second] = [0, 1].map(() => acknowledge([{ do: 'come' }]))
    expect(first).not.toBe(second)
  })

  it('says only sentences that are recorded', () => {
    const recorded = movementSentences()
    for (const sentence of recorded) expect(sentencesOf(sentence)).toEqual([sentence])
    for (const action of ['come', 'side', 'ahead', 'back'] as const) {
      const line = acknowledge([{ do: action } as never])!
      for (const sentence of sentencesOf(line)) expect(recorded).toContain(sentence)
    }
  })

  it('offers in its help only what the scene has', () => {
    for (const { stage } of SCENES) {
      const help = helpLine(stage)
      expect(help.includes('have a seat')).toBe(stage.seats.length > 0)
      expect(help.includes('give you a tour')).toBe(stage.things.length > 1)
      for (const { label } of stage.things.slice(0, 3)) expect(help).toContain('the ' + inSentence(label))
    }
  })

  it('suggests in its help only what it then understands', () => {
    const parts = (text: string) => text.split(/, | or /)
    for (const { label, stage } of SCENES) {
      const vocabulary = new Director(stage).vocabulary()
      const orders = sentencesOf(helpLine(stage)).flatMap((line) => {
        const [, how, what] = /^(Ask me to|I can show you|I could) (.*?)(?:, too)?\.$/.exec(line) ?? []
        return how
          ? parts(what).map((it) => (how === 'I can show you' ? `show me ${it}` : it.replace('you', 'me')))
          : []
      })
      expect(orders.length, label).toBeGreaterThan(3)
      for (const order of orders)
        expect(hear(order, vocabulary), `${label}: ${order}`).toEqual({
          actions: [expect.anything()],
          question: ''
        })
    }
  })
})
