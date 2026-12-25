import { hear } from '@ci-avatar/engine/walk'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AvatarOptions } from '../../../components/scene/avatar/AvatarOptions'
import { SCENES, sceneFor } from '../../../components/scene/environment/scenes'
import { getSystemPrompt } from './systemPrompt'

describe('personality guidance', () => {
  it('changes the companion style while preserving the common safety and identity rules', () => {
    const calm = getSystemPrompt('calm')
    const playful = getSystemPrompt('playful')

    for (const prompt of [calm, playful]) {
      expect(prompt).toContain('You are an AI, not a person, and may make mistakes')
      expect(prompt).toContain('send them to the local emergency number')
      expect(prompt).toContain('Never encourage or describe self-harm')
      expect(prompt).toMatch(/Begin with the answer [^\n]*$/)
      expect(prompt).toContain('Avoid controversial, political, religious or inappropriate topics')
    }
    expect(calm).toContain('calm, patient tone')
    expect(playful).toContain('light wit and a playful tone')
    expect(playful).not.toBe(calm)
  })

  it.each(['friendly', 'playful', 'unknown'])('keeps the %s style from passing for a person, and from a crisis', (style) => {
    const prompt = getSystemPrompt(style)
    expect(prompt).toContain('Never claim to be human.')
    expect(prompt).toContain('If the person talks about suicide or self-harm, do not redirect.')
    expect(prompt).toContain('Answer with care and point them to a crisis line: 988')
    expect(prompt).toContain('findahelpline.com')
  })

  it('falls back to the friendly style for an unknown preference', () => {
    expect(getSystemPrompt('unknown')).toBe(getSystemPrompt('friendly'))
  })
})

describe('what the model is told of its body', () => {
  it('is that the app moves it, with orders the app does take', () => {
    const [body] = getSystemPrompt().match(/The app moves your body.*/)!
    const [help, ...orders] = [...body.matchAll(/“(.+?)”/g)].map(([, words]) => words).reverse()
    expect(hear(help).actions).toEqual([{ do: 'help' }])
    expect(orders.length).toBeGreaterThan(3)
    const pointing = { things: [{ id: 'lamp', label: 'Lamp', words: ['lamp'] }], that: 'lamp' }
    for (const order of orders) expect(hear(order, pointing).question, order).toBe('')
  })
})

describe('what the model is told of the place', () => {
  const open = (id?: string) => vi.stubGlobal('window', { location: { search: id ? '?env=' + id : '' } })
  afterEach(() => vi.unstubAllGlobals())

  it('is the scene on the page, and nothing of it in the visitor’s own room', () => {
    open('kitchen')
    const { host, guide } = sceneFor('kitchen')
    expect(getSystemPrompt('friendly', host)).toContain(guide!.setting)
    const own = getSystemPrompt('friendly', host, true)
    expect(own).not.toContain('The visitor can see')
    expect(own).toContain('You play Maya')
    expect(own).toContain('the visitor’s own room')
  })

  it('is that nobody sees it, where nothing can be shown', () => {
    open('kitchen')
    const { host } = sceneFor('kitchen')
    expect(getSystemPrompt('friendly', host)).not.toContain('nobody can move you')
    expect(getSystemPrompt('friendly', host, false, true)).toContain('nobody can move you')
  })

  it('is short enough for a small model in the browser', () => {
    for (const { id, host } of SCENES) {
      open(id)
      for (const realRoom of [false, true])
        expect(getSystemPrompt('thoughtful', host ?? AvatarOptions.Aria, realRoom).length, id).toBeLessThan(
          2000
        )
    }
  })
})
