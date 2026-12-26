import { describe, expect, it } from 'vitest'
import { Director, hear, type StageEvent } from '@ci-avatar/engine/walk'
import { guideReply } from '../../../../services/llm/config/guide'
import { JUNE } from '../../avatar/AvatarOptions'
import { sceneFor, sceneInUrl } from '.'
import { bays, museumScenes } from './museum'

const visits = [
  ['1960s', ['cpu', 'tape', 'reader', 'printer'], 'tape', 'Wind the reels', 'Stop the reels'],
  ['1970s', ['cray', 'altair', 'apple', 'vax'], 'altair', 'Run the program', 'Stop the program'],
  ['1980s', ['c64', 'amiga', 'microvax', 'mac'], 'amiga', 'Start the demo', 'Stop the demo'],
  ['1990s', ['next', 'pentium', 'imac', 'thinkpad'], 'imac', 'Go online', 'Disconnect']
] as const

describe('the computer museum', () => {
  it('opens at the payroll room and keeps the four decades in order', () => {
    expect(sceneInUrl('?env=museum')).toBe('museum-1960s')
    expect(museumScenes.map((scene) => scene.id)).toEqual(visits.map(([decade]) => 'museum-' + decade))
  })

  it.each(visits)('%s has a working tour and a demonstration June can switch on and off', (decade, ids, active, on, off) => {
    const scene = sceneFor(sceneInUrl('?env=' + decade))
    expect(scene.id).toBe('museum-' + decade)
    expect(scene.host).toBe(JUNE)
    const { stage, look } = scene
    expect(stage.things.map(({ id }) => id)).toEqual(ids)
    const events: StageEvent[] = []
    const director = new Director(stage, { onEvent: (event) => events.push(event) })
    let touched: readonly number[] | undefined
    function run(text: string) {
      const { question, actions } = hear(text, director.vocabulary())
      expect(question, text).toBe('')
      expect(actions, text).toHaveLength(1)
      director.order(actions)
      for (let i = 0; i < 60 * 90; i++) {
        director.tick(1 / 60, { viewer: { x: 0, z: look.cameraDistance }, look: Math.PI })
        if (director.touch) touched = director.touch
        if (!director.busy) return
      }
      throw new Error('Tour timed out on ' + text)
    }
    run('Give me a tour')
    // The gallery layout stays fixed. The actual walking route starts at the closest machine.
    const lines = events.flatMap((event) => (event.type === 'say' ? [event.line] : []))
    expect(lines.sort()).toEqual(stage.things.map(({ line }) => line).sort())
    expect(events).toContainEqual(expect.objectContaining({ type: 'toured' }))

    const use = stage.things.find(({ id }) => id === active)!.use!
    expect([use.on, use.off]).toEqual([on, off])
    for (const [start, phrases] of [[true, use.onWords], [false, use.offWords]] as const) {
      for (const phrase of phrases ?? []) {
        expect(hear(phrase, director.vocabulary()), phrase).toMatchObject({
          actions: [{ do: 'use', what: active, on: start }],
          question: ''
        })
      }
    }
    touched = undefined
    run(on)
    expect(touched).toEqual(use.hand)
    expect(director.using).toContain(active)
    expect(events).toContainEqual(expect.objectContaining({ type: 'say', line: use.line }))
    run(off)
    expect(director.using).not.toContain(active)
    expect(events.filter(({ type }) => type === 'refused')).toEqual([])
  })

  it.each([
    ['museum-1980s', 'amiga', -0.16, 0.84, 0.3],
    ['museum-1990s', 'imac', 0.273, 0.82, 0.222]
  ] as const)('%s reaches the %s input device in its rotated bay', (room, id, side, height, front) => {
    const { things } = sceneFor(room).stage
    const i = things.findIndex((thing) => thing.id === id)
    const { x, z, yaw } = bays[i]
    const [hx, hy, hz] = things[i].use!.hand!
    const stand = things[i].stand!
    expect((hx - x) * Math.cos(yaw) - (hz - z) * Math.sin(yaw)).toBeCloseTo(side, 4)
    expect(hy).toBeCloseTo(height, 4)
    expect((hx - x) * Math.sin(yaw) + (hz - z) * Math.cos(yaw)).toBeCloseTo(front, 4)
    expect(Math.hypot(hx - stand.x, hz - stand.z)).toBeLessThan(0.7)
  })

  it.each(museumScenes)('$id offers a story, a question and its answer without a model', (scene) => {
    for (const [text, id] of [['Tell me a story', 'story'], ['Quiz me', 'quiz'], ['What’s the answer?', 'answer']]) {
      const topic = scene.guide!.topics.find((one) => one.id === id)
      expect(topic).toBeDefined()
      expect(guideReply(scene, text)?.response).toEqual(topic!.line)
    }
  })

  it('describes the IBM 5110 beside the Apple without adding a fifth stop', () => {
    const scene = sceneFor('museum-1970s')
    const portable = scene.guide!.topics.find((one) => one.id === 'portable')!
    for (const text of ['What is the portable computer?', 'Tell me about the IBM 5110'])
      expect(guideReply(scene, text)?.response).toBe(portable.line)
  })
})
