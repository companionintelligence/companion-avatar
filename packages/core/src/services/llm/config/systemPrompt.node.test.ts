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

  it('falls back to the friendly style for an unknown preference', () => {
    expect(getSystemPrompt('unknown')).toBe(getSystemPrompt('friendly'))
  })
})
