import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  FEMININE_GLB_CLIPS,
  GLB_CLIPS,
  ROCKETBOX_FEMALE_CLIPS,
  ROCKETBOX_MALE_CLIPS,
  VRMA_CLIPS,
  getGreetClip,
  getIdleClip
} from './config/animationClips'
import { clipsInOrder, queueClips } from './clipQueue'

const CLIPS = Object.values(GLB_CLIPS).slice(0, 6)
const [a, b, c, d, e] = CLIPS.map(({ name }) => name)

describe('the order in which clips load', () => {
  it.each([
    ['masculine', GLB_CLIPS],
    ['feminine', FEMININE_GLB_CLIPS],
    ['VRM', VRMA_CLIPS],
    ['Rocketbox female', ROCKETBOX_FEMALE_CLIPS],
    ['Rocketbox male', ROCKETBOX_MALE_CLIPS]
  ])('starts with standing and the greeting, and leaves none out: %s', (_label, catalog) => {
    const order = clipsInOrder(catalog)
    expect(order.slice(0, 2)).toEqual([getIdleClip(catalog), getGreetClip(catalog)])
    expect(order).toHaveLength(Object.keys(catalog).length)
    expect(new Set(order)).toEqual(new Set(Object.values(catalog)))
  })

  it('has the gestures and talking before the dances and the throw', () => {
    const order = clipsInOrder(GLB_CLIPS)
    const actions = order.findIndex(({ category }) => category === 'action')
    expect(order.slice(actions).every(({ category }) => category === 'action')).toBe(true)
    expect(order.slice(actions).map(({ name }) => name)).toEqual(expect.arrayContaining(['dance', 'throw']))
    expect(order.slice(0, actions).map(({ category }) => category)).toEqual(expect.arrayContaining(['gesture', 'communication']))
  })
})

describe('the clips that load while the avatar stands there', () => {
  /** A queue whose files arrive, and whose frames are drawn, when the test says so. */
  const queue = (atOnce = 2) => {
    const asked: string[] = []
    const taken: string[] = []
    const files = new Map<string, { arrive: () => void; fail: () => void }>()
    const frames: Array<() => void> = []
    const nameOf = (path: string) => CLIPS.find((clip) => clip.path === path)!.name
    const rest = queueClips(CLIPS.slice(0, 5), {
      atOnce,
      load: (path) => {
        asked.push(nameOf(path))
        return new Promise<string>((arrive, fail) =>
          files.set(nameOf(path), { arrive: () => arrive(path), fail: () => fail(new Error('404')) })
        )
      },
      take: ({ name }) => taken.push(name),
      turn: (isUrgent) => new Promise((go) => (isUrgent ? frames.unshift(go) : frames.push(go)))
    })
    const settle = () => new Promise<void>((go) => setTimeout(go))
    return {
      rest,
      asked,
      taken,
      arrive: async (...names: string[]) => {
        names.forEach((name) => files.get(name)!.arrive())
        await settle()
      },
      fail: async (name: string) => {
        files.get(name)!.fail()
        await settle()
      },
      drawFrame: async () => {
        frames.shift()?.()
        await settle()
      }
    }
  }

  /** Started, and with the first clip handed over: from then on several load at once. */
  const afterFirst = async () => {
    const parts = queue()
    parts.rest.start()
    await parts.arrive(a)
    await parts.drawFrame()
    return parts
  }

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks for nothing before it is started, then for the first alone, then for a few at a time, in order', async () => {
    const { rest, asked, arrive, drawFrame } = queue()
    expect(asked).toEqual([])
    rest.start()
    expect(asked).toEqual([a])
    await arrive(a)
    expect(asked).toEqual([a])
    await drawFrame()
    expect(asked).toEqual([a, b, c])
    await arrive(c)
    await drawFrame()
    expect(asked).toEqual([a, b, c, d])
  })

  it('hands over one clip in a frame', async () => {
    const { rest, taken, arrive, drawFrame } = await afterFirst()
    await arrive(b, c)
    expect(taken).toEqual([a])
    await drawFrame()
    expect(taken).toEqual([a, b])
    await drawFrame()
    expect(taken).toEqual([a, b, c])
    expect(rest.awaits(c)).toBe(false)
  })

  it('gives the reading of a file a frame of its own too', async () => {
    const frames: Array<() => void> = []
    const seen: string[] = []
    const rest = queueClips(CLIPS.slice(0, 1), {
      load: async (path, turn) => {
        await turn()
        seen.push('read')
        return path
      },
      take: () => seen.push('taken'),
      turn: () => new Promise((go) => frames.push(go))
    })
    const drawFrame = async () => {
      frames.shift()?.()
      await new Promise((go) => setTimeout(go))
    }
    rest.start()
    await drawFrame()
    expect(seen).toEqual(['read'])
    await drawFrame()
    expect(seen).toEqual(['read', 'taken'])
  })

  it('reads a clip that is wanted at once without waiting, and hands it over in the next frame', async () => {
    const seen: string[] = []
    let drawFrame = () => {}
    const rest = queueClips(CLIPS.slice(0, 1), {
      load: async (path, turn) => {
        await turn()
        seen.push('read')
        return path
      },
      take: () => seen.push('taken'),
      // The others never get their turn
      turn: (isUrgent) => new Promise((go) => isUrgent && (drawFrame = go))
    })
    const settle = () => new Promise((go) => setTimeout(go))
    rest.start()
    await settle()
    expect(seen).toEqual([])
    rest.hurry(a)
    await settle()
    expect(seen).toEqual(['read'])
    drawFrame()
    await settle()
    expect(seen).toEqual(['read', 'taken'])
  })

  it('loads a clip that is asked for at once, whatever is on its way, and lets it skip the line', async () => {
    const { rest, asked, arrive, drawFrame, taken } = await afterFirst()
    rest.hurry(e)
    expect(asked).toEqual([a, b, c, e])
    rest.hurry(e)
    expect(asked).toEqual([a, b, c, e])
    await arrive(b, c, e)
    await drawFrame()
    expect(taken).toEqual([a, e])
    expect(rest.awaits(e)).toBe(false)
  })

  it('hands over a clip that is asked for before the others that wait for a frame', async () => {
    const { rest, taken, arrive, drawFrame } = await afterFirst()
    await arrive(b, c)
    rest.hurry(c)
    await arrive()
    expect(taken).toEqual([a, c])
    await drawFrame()
    expect(taken).toEqual([a, c, b])
  })

  it('starts no other clip while one that is asked for loads: they would share the line, and it would come late', async () => {
    const { rest, asked, arrive, drawFrame } = await afterFirst()
    rest.hurry(e)
    await arrive(b, c)
    await drawFrame()
    await drawFrame()
    expect(asked).toEqual([a, b, c, e])
    await arrive(e)
    await drawFrame()
    expect(asked).toEqual([a, b, c, e, d])
  })

  it('goes on loading a few at a time when a clip is asked for that is already there', async () => {
    const { rest, asked, arrive, drawFrame } = await afterFirst()
    rest.hurry(a)
    await arrive(b)
    await drawFrame()
    expect(asked).toEqual([a, b, c, d])
  })

  it('starts with a clip that was asked for before the avatar could be seen', () => {
    const { rest, asked } = queue()
    rest.hurry(d)
    expect(asked).toEqual([])
    rest.start()
    expect(asked).toEqual([d])
  })

  it('awaits a clip until it is handed over, and none that is not in line', async () => {
    const { rest, arrive, drawFrame } = queue()
    expect(rest.awaits(a)).toBe(true)
    expect(rest.awaits('no such clip')).toBe(false)
    rest.start()
    await arrive(a)
    expect(rest.awaits(a)).toBe(true)
    await drawFrame()
    expect(rest.awaits(a)).toBe(false)
  })

  it('leaves out a clip that fails and goes on with the others', async () => {
    const { rest, asked, taken, fail } = queue()
    rest.start()
    await fail(a)
    expect(rest.awaits(a)).toBe(false)
    expect(taken).toEqual([])
    expect(asked).toEqual([a, b, c])
  })

  it('hands nothing to an avatar that is gone, and goes on where it was when it is started again', async () => {
    const { rest, asked, taken, arrive, drawFrame } = await afterFirst()
    rest.stop()
    await arrive(b, c)
    await drawFrame()
    await drawFrame()
    expect(taken).toEqual([a])
    expect(asked).toEqual([a, b, c])
    expect(rest.awaits(b)).toBe(true)

    rest.start()
    await arrive(b, c)
    await drawFrame()
    await drawFrame()
    expect(new Set(taken)).toEqual(new Set([a, b, c]))
  })
})
