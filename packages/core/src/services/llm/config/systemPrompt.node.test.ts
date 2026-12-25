import { describe, expect, it } from 'vitest'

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
