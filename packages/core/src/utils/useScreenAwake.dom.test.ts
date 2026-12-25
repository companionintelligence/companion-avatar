import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useScreenAwake } from './useScreenAwake'

const withWakeLock = (request = vi.fn(async () => ({ release: vi.fn(async () => {}) }))) => {
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
  return request
}

/** The page is put away or brought back, as the system reports it. */
const show = async (visibilityState: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibilityState })
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
}

const render = async (active: boolean) => {
  const hook = renderHook((props: { active: boolean }) => useScreenAwake(props.active), { initialProps: { active } })
  await act(async () => {})
  return { set: (next: boolean) => act(async () => hook.rerender({ active: next })), unmount: hook.unmount }
}

describe('useScreenAwake', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'wakeLock')
    Reflect.deleteProperty(document, 'visibilityState')
  })

  it('holds the screen on during a conversation and lets it go afterwards', async () => {
    const release = vi.fn(async () => {})
    const request = withWakeLock(vi.fn(async () => ({ release })))
    const hook = await render(false)
    expect(request).not.toHaveBeenCalled()

    await hook.set(true)
    expect(request).toHaveBeenCalledExactlyOnceWith('screen')
    expect(release).not.toHaveBeenCalled()

    await hook.set(false)
    expect(release).toHaveBeenCalledOnce()
  })

  it('asks again when the page comes back, because the system ends the request with the page', async () => {
    const request = withWakeLock()
    const hook = await render(true)
    await show('hidden')
    expect(request).toHaveBeenCalledTimes(1)
    await show('visible')
    expect(request).toHaveBeenCalledTimes(2)

    await hook.set(false)
    await show('visible')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('holds one request at a time, also when the system did not end the one before', async () => {
    const releases = [vi.fn(async () => {}), vi.fn(async () => {})]
    let asked = 0
    withWakeLock(vi.fn(async () => ({ release: releases[asked++] })))
    const hook = await render(true)
    await show('visible')
    expect(releases[0]).toHaveBeenCalledOnce()
    expect(releases[1]).not.toHaveBeenCalled()

    await hook.set(false)
    expect(releases[1]).toHaveBeenCalledOnce()
  })

  it('lets go of a screen that is granted after the conversation is over', async () => {
    const release = vi.fn(async () => {})
    let grant = (_lock: { release: typeof release }) => {}
    withWakeLock(vi.fn(() => new Promise<{ release: typeof release }>((resolve) => (grant = resolve))))
    const hook = await render(true)
    hook.unmount()
    await act(async () => grant({ release }))
    expect(release).toHaveBeenCalledOnce()
  })

  it('leaves the screen alone where the request is refused or missing', async () => {
    const request = withWakeLock(vi.fn(async () => Promise.reject(new DOMException('no', 'NotAllowedError'))))
    await render(true)
    expect(request).toHaveBeenCalledOnce()

    Reflect.deleteProperty(navigator, 'wakeLock')
    await render(true)
  })
})
