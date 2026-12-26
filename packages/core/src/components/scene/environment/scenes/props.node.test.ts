import { describe, expect, it } from 'vitest'
import { Director, hear, type StageEvent } from '@ci-avatar/engine/walk'
import { commandsFor } from '../../../../services/stage/stageCommands'
import { machineRoom } from './machineRoom'

const { stage } = machineRoom

function visit() {
  const events: StageEvent[] = []
  const d = new Director(stage, { onEvent: (e) => events.push(e) })
  const run = (text: string, until = () => !d.busy) => {
    const order = hear(text, d.vocabulary())
    expect(order.question, text).toBe('')
    expect(order.actions, text).toHaveLength(1)
    d.order(order.actions)
    for (let i = 0; i < 2400; i++) {
      d.tick(1 / 60, { viewer: { x: 0, z: 2.9 }, look: Math.PI })
      if (until()) return
    }
    throw new Error(text + ' timed out')
  }
  return { d, events, run }
}

describe('handling machine-room props', () => {
  it('clears the desk before delivering the time cards from the museum guide', () => {
    const { d, events, run } = visit()
    run('Put the spare reel on the tape shelf')
    run('Take the time cards to the desk')
    expect(d.item('cards')?.at).toEqual(d.item('cp500')?.slot?.at)
    expect(events.filter((e) => e.type === 'refused')).toEqual([])
  })

  it('carries the spare reel to the drive, then the cards to the empty desk and back', () => {
    const { d, events, run } = visit()
    run('Put the spare reel on the tape shelf')
    expect(d.item('spare')?.at).toEqual(d.item('tape')?.slot?.at)
    run('Grab punch cards')
    expect(d.carrying).toBe('cards')
    const state = {
      seated: false,
      following: false,
      away: true,
      using: [],
      carrying: d.carrying,
      placements: d.placements
    }
    const choices = commandsFor(stage, state).show.filter((button) => button.id.startsWith('place-'))
    expect(choices.map((c) => c.id)).toEqual(['place-ramac', 'place-cp500'])
    for (const button of choices) expect(hear(button.say, d.vocabulary()).actions).toEqual(button.actions)
    run('Put them on the desk')
    expect(d.item('cards')?.at).toEqual(d.item('cp500')?.slot?.at)
    run('Move the cards to the card tray')
    expect(d.item('cards')?.at).toEqual(d.item('ramac')?.slot?.at)
    expect(events.filter((e) => e.type === 'refused')).toEqual([])
    expect(new Director(stage).item('spare')?.at).toEqual(d.item('cp500')?.slot?.at)
  })

  it('keeps a held item on stop, refuses a second, and never stacks two in a single slot', () => {
    const { d, run, events } = visit()
    run('Take the reel to the tape shelf', () => d.carrying === 'spare' && d.moving)
    run('Stop')
    expect(d.carrying).toBe('spare')
    expect(d.touch).toEqual(d.item('spare')?.at)
    run('Touch the tape unit')
    run('Pick up the cards')
    run('Place it on the card tray')
    expect(events.filter((e) => e.type === 'refused').map((e) => e.trouble)).toEqual([
      'handsFull',
      'handsFull',
      'occupied'
    ])
    expect(d.carrying).toBe('spare')
    d.enter(stage)
    expect(d.carrying).toBeUndefined()
    expect(d.item('spare')?.at).toEqual(d.item('cp500')?.slot?.at)
  })

  it('understands the short pickup label and a spoken destination', () => {
    const { d } = visit()
    expect(hear('Grab spare reel', d.vocabulary()).actions).toEqual([{ do: 'fetch', what: 'spare' }])
    expect(hear('Place the spare reel on the tape shelf', d.vocabulary()).actions).toEqual([
      { do: 'fetch', what: 'spare', to: 'tape' }
    ])
  })

  it('uses fixed equipment without picking it up', () => {
    const { d, run, events } = visit()
    run('Wind the tape')
    expect(d.using).toContain('tape')
    run('Stop winding')
    expect(d.using).not.toContain('tape')
    run('Grab the tape unit')
    expect(d.carrying).toBeUndefined()
    expect(events).toContainEqual(expect.objectContaining({ type: 'refused', trouble: 'carry' }))
    expect(hear('Put it on my calendar', d.vocabulary()).actions).toEqual([])
  })
})
