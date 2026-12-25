import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { keepAwake } from './awake'

/** A page and a browser that gives a lock only after a touch, as Safari does. */
let page: EventTarget & { hidden: boolean }
let touched: boolean
let locks: (EventTarget & { released: boolean; release: () => Promise<void> })[]

const settle = () => new Promise((resolve) => setTimeout(resolve))
const start = async (onChange: (awake: boolean) => void) => {
  const letSleep = keepAwake(onChange)
  await settle()
  return letSleep
}
const touch = async () => {
  touched = true
  page.dispatchEvent(new Event('pointerup'))
  await settle()
}

beforeEach(() => {
  page = Object.assign(new EventTarget(), { hidden: false })
  touched = false
  locks = []
  const request = async () => {
    if (!touched) throw new Error('touch the page first')
    const lock = Object.assign(new EventTarget(), {
      released: false,
      release: async () => {
        lock.released = true
        lock.dispatchEvent(new Event('release'))
      }
    })
    locks.push(lock)
    return lock
  }
  vi.stubGlobal('document', page)
  vi.stubGlobal('navigator', { wakeLock: { request } })
})
afterEach(() => vi.unstubAllGlobals())

describe('keepAwake', () => {
  it('asks again at a touch, once', async () => {
    const onChange = vi.fn()
    await start(onChange)
    expect(onChange).not.toHaveBeenCalled()
    await touch()
    await touch()
    expect(onChange.mock.calls).toEqual([[true]])
    expect(locks).toHaveLength(1)
  })

  it('tells when the browser takes it back, and asks again when the page returns', async () => {
    const onChange = vi.fn()
    await start(onChange)
    await touch()
    page.hidden = true
    await locks[0].release()
    page.hidden = false
    page.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(onChange.mock.calls).toEqual([[true], [false], [true]])
  })

  it('says nothing more once the screen may sleep', async () => {
    const onChange = vi.fn()
    const letSleep = await start(onChange)
    await touch()
    letSleep()
    await touch()
    expect(locks.map(({ released }) => released)).toEqual([true])
    expect(onChange.mock.calls).toEqual([[true]])
  })

  it('does nothing in a browser without it', async () => {
    vi.stubGlobal('navigator', {})
    const onChange = vi.fn()
    const letSleep = await start(onChange)
    letSleep()
    await touch()
    expect(onChange).not.toHaveBeenCalled()
  })
})
