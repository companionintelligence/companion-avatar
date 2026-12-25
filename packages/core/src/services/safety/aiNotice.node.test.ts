import { describe, expect, it } from 'vitest'

import { aiNoticeDue, aiNoticeTold } from './aiNotice'

describe('the AI notice', () => {
  it('is due at the start, and then every hour', () => {
    expect(aiNoticeDue(0)).toBe(true)
    aiNoticeTold(5000)
    expect(aiNoticeDue(5000)).toBe(false)
    expect(aiNoticeDue(5000 + 59 * 60_000)).toBe(false)
    expect(aiNoticeDue(5000 + 60 * 60_000)).toBe(true)
  })
})
