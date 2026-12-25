import { describe, expect, it, vi } from 'vitest'
import { watchXRVoiceSession } from './xrVoiceSession'

function setup(visibilityState = 'visible') {
  const session = Object.assign(new EventTarget(), { visibilityState })
  const cancel = vi.fn()
  const stop = vi.fn()
  const cleanup = watchXRVoiceSession(session, cancel, stop)
  const change = (next: string) => {
    session.visibilityState = next
    session.dispatchEvent(new Event('visibilitychange'))
  }
  return { session, change, cancel, stop, cleanup }
}

describe('immersive voice lifecycle', () => {
  it('preserves permission prompts and stops hidden capture and audio without resuming either', () => {
    const { change, cancel, stop, cleanup } = setup()
    change('visible-blurred')
    change('visible')
    expect(cancel).not.toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
    change('hidden')
    change('visible')
    expect(cancel).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
    cleanup()
  })

  it('stops immediately when joining a hidden session', () => {
    const { cancel, stop, cleanup } = setup('hidden')
    expect(cancel).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
    cleanup()
  })

  it('retires the ended session so it cannot interrupt the next one', () => {
    const { session, change, cancel, stop, cleanup } = setup()
    session.dispatchEvent(new Event('end'))
    change('hidden')
    cleanup()
    expect(cancel).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('unmounting the button releases input without interrupting unrelated page speech', () => {
    const { session, change, cancel, stop, cleanup } = setup()
    cleanup()
    session.dispatchEvent(new Event('end'))
    change('hidden')
    expect(cancel).toHaveBeenCalledOnce()
    expect(stop).not.toHaveBeenCalled()
  })
})
