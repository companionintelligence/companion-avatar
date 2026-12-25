import { afterEach, describe, expect, it, vi } from 'vitest'

import { PICTURE_STORAGE_KEY, pictureLevels, placeOf, rememberedPicture, rememberPicture, workOf } from './pictureLevels'

const phone = { pixelRatio: 1.5, useShadows: false, avatarSelfShadows: true }
const iPhone = { ...phone, avatarSelfShadows: false }
const tablet = { pixelRatio: 1.5, useShadows: true, avatarSelfShadows: true }
const iPad = { ...tablet, avatarSelfShadows: false }
const desktop = (screenRatio: number) => ({ pixelRatio: Math.min(screenRatio, 2), useShadows: true, avatarSelfShadows: true })

/** A level as "1.5" or, with shadows, "1.5+". */
const short = (levels: ReturnType<typeof pictureLevels>) =>
  levels.map(({ pixelRatio, shadows }) => `${+pixelRatio.toFixed(2)}${shadows ? '+' : ''}`)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the levels of a picture', () => {
  it.each([
    ['an iPhone, where an avatar does not shade itself', iPhone, 3, 390, 844, ['1', '1.5', '2']],
    ['an older iPhone', iPhone, 2, 375, 667, ['1', '1.5', '2']],
    ['an Android phone', phone, 2.625, 412, 915, ['1', '1.5', '2', '2+']],
    ['a phone with a coarse screen', phone, 1.75, 360, 780, ['1', '1.5', '1.75', '1.75+']],
    ['an iPad', iPad, 2, 1032, 1376, ['1', '1.5', '1.5+', '2+']],
    ['an Android tablet', tablet, 2, 820, 1180, ['1', '1.5', '1.5+', '2+']],
    ['a plain screen', desktop(1), 1, 1920, 1080, ['0.75', '1', '1+']],
    ['a laptop at 125 %', desktop(1.25), 1.25, 1536, 864, ['1', '1.25', '1.25+']],
    ['a laptop with a fine screen', desktop(2), 2, 1512, 982, ['1', '1.5', '2', '2+']],
    ['a 4K screen', desktop(2), 2, 1920, 1200, ['1', '1.5', '2', '2+']],
    ['a 5K screen', desktop(2), 2, 2560, 1440, ['1', '1.58', '1.58+']]
  ])('of %s', (_label, quality, screenRatio, width, height, levels) => {
    expect(short(pictureLevels(quality, screenRatio, width, height))).toEqual(levels)
  })

  it('get heavier from one to the next', () => {
    for (const [quality, screenRatio, width, height] of [
      [phone, 3, 390, 844],
      [tablet, 2, 1032, 1376],
      [desktop(1), 1, 1366, 768],
      [desktop(2), 2, 2560, 1440]
    ] as const) {
      const work = pictureLevels(quality, screenRatio, width, height).map((level) => workOf(level, width, height))
      expect(work).toEqual([...work].sort((a, b) => a - b))
      expect(new Set(work).size).toBe(work.length)
    }
  })

  it('never ask for more pixels than a 4K laptop has', () => {
    for (const [width, height] of [[2560, 1440], [3008, 1692], [3840, 2160]]) {
      const best = pictureLevels(desktop(2), 2, width, height).at(-1)!
      expect(width * height * best.pixelRatio ** 2).toBeLessThanOrEqual(3840 * 2400 * 1.0001)
    }
  })
})

describe('where a device starts', () => {
  it.each([
    ['a phone', phone, 3, 390, 844, '1.5'],
    ['a tablet', tablet, 2, 1032, 1376, '1.5+'],
    ['a desktop', desktop(1), 1, 1920, 1080, '1+'],
    ['a desktop with a fine screen', desktop(2), 2, 1512, 982, '2+']
  ])('%s starts as it did before', (_label, quality, screenRatio, width, height, level) => {
    const levels = pictureLevels(quality, screenRatio, width, height)
    const place = placeOf({ pixelRatio: quality.pixelRatio, shadows: quality.useShadows }, levels)
    expect(short(levels)[place]).toBe(level)
  })

  it('takes the nearest level that is no more than the one it had', () => {
    const levels = pictureLevels(phone, 2.625, 412, 915)
    expect(placeOf({ pixelRatio: 1.9, shadows: false }, levels)).toBe(1)
    expect(placeOf({ pixelRatio: 3, shadows: false }, levels)).toBe(2)
    expect(placeOf({ pixelRatio: 0.75, shadows: true }, levels)).toBe(0)
  })
})

describe('what is remembered', () => {
  const stored = (value: string | null) => vi.stubGlobal('localStorage', { getItem: () => value })

  it('comes back as it was', () => {
    let kept: [string, string] | undefined
    vi.stubGlobal('localStorage', { setItem: (...entry: [string, string]) => (kept = entry), getItem: () => kept![1] })
    rememberPicture({ pixelRatio: 2.5, shadows: true, full: true })
    expect(kept![0]).toBe(PICTURE_STORAGE_KEY)
    expect(rememberedPicture()).toEqual({ pixelRatio: 2.5, shadows: true, full: true })
  })

  it.each([null, '', 'nonsense', 'null', '[]', '{"pixelRatio":"fine"}', '{"pixelRatio":0}'])('is nothing for %j', (value) => {
    stored(value)
    expect(rememberedPicture()).toBeNull()
  })

  it('is nothing where the browser has no storage', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(rememberedPicture()).toBeNull()
    expect(() => rememberPicture({ pixelRatio: 2, shadows: false, full: false })).not.toThrow()
  })
})
