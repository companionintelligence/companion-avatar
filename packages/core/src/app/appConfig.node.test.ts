import { afterEach, describe, expect, it, vi } from 'vitest'

/** The settings of a new visit, in a browser with this storage. */
const visit = async (storage: Pick<Storage, 'getItem' | 'setItem'> | undefined) => {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  return import('./appConfig')
}
/** A browser that remembers, with this in the place of the switches. */
const remembering = (kept: string | null = null) => ({
  getItem: () => kept,
  setItem: (_: string, value: string) => void (kept = value)
})

describe('appConfig: the switches from one visit to the next', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('are as they were left, and the microphone is off', async () => {
    const browser = remembering()
    const before = await visit(browser)
    const left = { bargeInEnabled: false, autoSubmitEnabled: true, webGPUEnabled: false }
    before.AppConfigState.set({ ...left, microphone: true })
    before.keepSwitches()

    const after = await visit(browser)
    expect(after.AppConfigState.get()).toEqual({ ...left, microphone: false })
  })

  it.each(['null', '"no"', '{"bargeInEnabled":"no","microphone":true}', '{', null])(
    'are the usual ones when %s was stored',
    async (kept) => {
      const { AppConfigState, initialAppConfig } = await visit(remembering(kept))
      expect(AppConfigState.get()).toEqual(initialAppConfig)
    }
  )

  it('hold for this visit where nothing can be stored', async () => {
    const refuse = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    const { AppConfigState, initialAppConfig, keepSwitches } = await visit({ getItem: refuse, setItem: refuse })
    expect(AppConfigState.get()).toEqual(initialAppConfig)
    AppConfigState.set((now) => ({ ...now, bargeInEnabled: false }))
    expect(keepSwitches).not.toThrow()
    expect(AppConfigState.get().bargeInEnabled).toBe(false)
  })
})
