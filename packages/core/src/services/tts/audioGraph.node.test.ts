import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { __resetAudioGraph, getAudioGraph, setEars, setVoicePosition } from './audioGraph'

describe('shared audio graph', () => {
  it('returns null outside a browser instead of throwing', () => {
    // Imported by node tests transitively; blowing up here would take out
    // unrelated suites.
    __resetAudioGraph()
    expect(getAudioGraph()).toBeNull()
  })

  it('returns null on a device that refuses a context, and tries again the next time', () => {
    __resetAudioGraph()
    const refuse = vi.fn(function () {
      throw new Error('no audio device')
    })
    vi.stubGlobal('window', {})
    vi.stubGlobal('AudioContext', refuse)
    expect(getAudioGraph()).toBeNull()
    expect(getAudioGraph()).toBeNull()
    expect(refuse).toHaveBeenCalledTimes(2)
    vi.unstubAllGlobals()
  })
})

describe('a voice with a place in the room', () => {
  const param = () => ({ value: 0 })
  const place = () => ({ positionX: param(), positionY: param(), positionZ: param() })
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() })
  let contexts: Context[] = []
  class Context {
    state = 'running'
    destination = { name: 'speakers' }
    listener = {
      ...place(),
      forwardX: param(),
      forwardY: param(),
      forwardZ: param(),
      upX: param(),
      upY: param(),
      upZ: param()
    }
    panners: (ReturnType<typeof node> & ReturnType<typeof place> & { refDistance?: number })[] = []
    analyser = node()
    constructor() {
      contexts.push(this)
    }
    createAnalyser = () => this.analyser
    createPanner = () => {
      const panner = { ...node(), ...place() }
      this.panners.push(panner)
      return panner
    }
  }
  beforeEach(() => {
    contexts = []
    __resetAudioGraph()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('AudioContext', Context)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    __resetAudioGraph()
  })
  const up = { x: 0, y: 1, z: 0 }
  const ahead = { x: 0, y: 0, z: -1 }

  it('comes from where the avatar is, and from the speakers again when that is taken back', () => {
    setVoicePosition([1, 1.5, -2])
    const [{ panners, analyser, destination }] = contexts
    expect(panners).toHaveLength(1)
    expect(panners[0]).toMatchObject({ positionX: { value: 1 }, positionY: { value: 1.5 }, positionZ: { value: -2 } })
    expect(analyser.connect).toHaveBeenLastCalledWith(panners[0])
    setVoicePosition(null)
    expect(panners[0].disconnect).toHaveBeenCalled()
    expect(analyser.connect).toHaveBeenLastCalledWith(destination)
  })

  it('leaves out steps too small to hear', () => {
    setVoicePosition([1, 1.5, -2], 0.05)
    const [{ panners }] = contexts
    setVoicePosition([1.02, 1.5, -2], 0.05)
    expect(panners[0].positionX.value).toBe(1)
    setVoicePosition([1.2, 1.5, -2], 0.05)
    expect(panners[0].positionX.value).toBe(1.2)
  })

  it('listens from the visitor, but opens no audio for a scene that makes no sound', () => {
    setEars({ x: 0, y: 1.6, z: 2 }, ahead, up)
    expect(contexts).toEqual([])
    getAudioGraph()
    setEars({ x: 0, y: 1.6, z: 2 }, ahead, up)
    const [{ listener }] = contexts
    expect(listener).toMatchObject({ positionZ: { value: 2 }, forwardZ: { value: -1 }, upY: { value: 1 } })
  })

  it('follows a turn of the head as well as a step', () => {
    getAudioGraph()
    setEars({ x: 0, y: 1.6, z: 2 }, ahead, up)
    const [{ listener }] = contexts
    setEars({ x: 0, y: 1.6, z: 2 }, { x: 1, y: 0, z: 0 }, up)
    expect(listener.forwardX.value).toBe(1)
    expect(listener.forwardZ.value).toBe(0)
  })

  it('keeps the voice at its recorded level at talking distance once somebody listens from a place', () => {
    setVoicePosition([0, 1.5, 0])
    const [{ panners }] = contexts
    expect(panners[0].refDistance).toBe(1)
    setEars({ x: 0, y: 1.6, z: 1.8 }, ahead, up)
    expect(panners[0].refDistance).toBe(1.5)
  })

  // Every avatar on a page without a room says so as it appears, and the audio system takes a while to start.
  it('does not start the audio system for a voice that has no place in the room', () => {
    setVoicePosition(null)
    expect(contexts).toEqual([])
  })

  it('moves the ears through the old setters where a browser has no others', () => {
    setVoicePosition([0, 1.6, 0])
    const old = { setPosition: vi.fn(), setOrientation: vi.fn() }
    Object.assign(contexts[0], { listener: old })
    setEars({ x: 1, y: 2, z: 3 }, ahead, up)
    expect(old.setPosition).toHaveBeenCalledWith(1, 2, 3)
    expect(old.setOrientation).toHaveBeenCalledWith(0, 0, -1, 0, 1, 0)
  })
})
