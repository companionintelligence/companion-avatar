import { afterEach, describe, expect, it, vi } from 'vitest'

import { sceneFor } from '../../../components/scene/environment/scenes'
import { getSystemPrompt } from './systemPrompt'

describe('personality guidance', () => {
  it('changes the companion style while preserving the common safety and identity rules', () => {
    const calm = getSystemPrompt('calm')
    const playful = getSystemPrompt('playful')

    expect(calm).toContain('clarify that you are an AI and may make mistakes')
    expect(calm).toContain('calm, patient tone')
    expect(playful).toContain('light wit and a playful tone')
    expect(playful).not.toBe(calm)
  })

  it('falls back to the friendly style for an unknown preference', () => {
    expect(getSystemPrompt('unknown')).toBe(getSystemPrompt('friendly'))
  })
})

describe('what the model is told of the place', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is the scene on the page, and nothing of it in the visitor’s own room', () => {
    vi.stubGlobal('window', { location: { search: '?env=kitchen' } })
    const { host, guide } = sceneFor('kitchen')
    expect(getSystemPrompt('friendly', host)).toContain(guide!.setting)
    const own = getSystemPrompt('friendly', host, true)
    expect(own).not.toContain(guide!.setting)
    expect(own).toContain('You play Maya')
  })
})
