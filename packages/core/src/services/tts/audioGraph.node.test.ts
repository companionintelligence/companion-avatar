import { afterEach, describe, expect, it, vi } from 'vitest'

import { __resetAudioGraph, getAudioGraph, setListenerPose, setVoicePosition } from './audioGraph'

describe('shared audio graph', () => {
  it('returns null outside a browser instead of throwing', () => {
    // Imported by node tests transitively; blowing up here would take out
    // unrelated suites.
    __resetAudioGraph()
    expect(getAudioGraph()).toBeNull()
  })
})

describe('the listener', () => {
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 } })
  const param = () => ({ value: 0 })
  const hears = (listener: object) => {
    class FakeContext {
      state = 'running'
      destination = {}
      listener = listener
      createAnalyser = node
      createPanner = node
    }
    vi.stubGlobal('window', {})
    vi.stubGlobal('AudioContext', FakeContext)
    __resetAudioGraph()
  }
  afterEach(() => {
    __resetAudioGraph()
    vi.unstubAllGlobals()
  })

  it('goes where the headset is while the voice has a place in the room', () => {
    const listener = Object.fromEntries(['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].map((key) => [key, param()]))
    hears(listener)

    setListenerPose([1, 2, 3], [0, 0, -1], [0, 1, 0])
    expect(listener.positionX.value).toBe(0)

    setVoicePosition([0, 1.6, 0])
    setListenerPose([1, 2, 3], [0.6, 0, -0.8], [0, 1, 0])
    expect(Object.values(listener).map(({ value }) => value)).toEqual([1, 2, 3, 0.6, 0, -0.8, 0, 1, 0])
  })

  // Every avatar shown on a screen says so as it appears, and the audio system takes a while to start.
  it('does not start the audio system for a voice that has no place in the room', () => {
    const started = vi.fn()
    vi.stubGlobal('window', {})
    vi.stubGlobal('AudioContext', class { constructor() { started() } })
    __resetAudioGraph()
    setVoicePosition(null)
    expect(started).not.toHaveBeenCalled()
  })

  it('is moved through the old setters where a browser has no others', () => {
    const listener = { setPosition: vi.fn(), setOrientation: vi.fn() }
    hears(listener)
    setVoicePosition([0, 1.6, 0])
    setListenerPose([1, 2, 3], [0, 0, -1], [0, 1, 0])
    expect(listener.setPosition).toHaveBeenCalledWith(1, 2, 3)
    expect(listener.setOrientation).toHaveBeenCalledWith(0, 0, -1, 0, 1, 0)
  })
})
