import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { BENCH_AVATARS, ratioName, settingName, settingsFor } from './plan'

describe('settingsFor', () => {
  it('tries 1.5, 2 and the ratio of the screen, the easiest first, each without and with shadows', () => {
    expect(settingsFor(3, 390, 664).map(settingName)).toEqual([
      '1.5× without shadows',
      '1.5× with shadows',
      '2× without shadows',
      '2× with shadows',
      '3× without shadows',
      '3× with shadows'
    ])
  })

  it('tries the ratio of the screen once when it is one of the others', () => {
    expect(settingsFor(2, 820, 1106).map(({ ratio }) => ratio)).toEqual([1.5, 1.5, 2, 2])
  })

  it('tries finer than the screen, but not on a canvas that a browser may refuse', () => {
    expect(settingsFor(1, 1920, 1080).map(({ ratio }) => ratio)).toEqual([1, 1, 1.5, 1.5, 2, 2])
    expect(settingsFor(1, 3840, 2160).map(({ ratio }) => ratio)).toEqual([1, 1])
  })

  it('always tries what the screen has, however large it is', () => {
    expect(settingsFor(2.5, 2560, 1440).map(({ ratio }) => ratio)).toEqual([1.5, 1.5, 2, 2, 2.5, 2.5])
  })
})

describe('ratioName', () => {
  it('has no more digits than it needs', () => {
    expect([1, 1.5, 1.25, 2.0000001].map(ratioName)).toEqual(['1×', '1.5×', '1.25×', '2×'])
  })
})

describe('BENCH_AVATARS', () => {
  it('names files that exist, but for the avatar that is drawn in code', () => {
    const files = BENCH_AVATARS.filter(({ source }) => source.startsWith('/'))
    expect(files).toHaveLength(BENCH_AVATARS.length - 1)
    for (const { source } of files) expect(existsSync(fileURLToPath(new URL(`../../../..${source}`, import.meta.url))), source).toBe(true)
    expect(BENCH_AVATARS.at(-1)?.source).toMatch(/^orb:/)
  })
})
