import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { __resetAudioGraph, getAudioGraph, wakeAudioOnFirstGesture } from './audioGraph'

/** Safari on iPhone: silent until the page asks for sound inside a tap or a key press. Asked at another time, it never answers. */
const resume = vi.fn(function (this: { state: string }) {
  if (!['touchend', 'click', 'keydown'].includes(window.event?.type ?? '')) return new Promise<void>(() => {})
  this.state = 'running'
  return Promise.resolve()
})
class SafariAudioContext {
  state = 'suspended'
  resume = resume
}

const happens = async (type: string) => {
  document.body.dispatchEvent(new Event(type, { bubbles: true }))
  await new Promise((resolve) => setTimeout(resolve))
}
const sound = () => getAudioGraph()?.context.state

describe('wakeAudioOnFirstGesture', () => {
  let stop: () => void

  beforeEach(() => {
    vi.stubGlobal('AudioContext', SafariAudioContext)
    stop = wakeAudioOnFirstGesture()
  })
  afterEach(() => {
    stop()
    __resetAudioGraph()
    resume.mockClear()
    vi.unstubAllGlobals()
  })

  it.each(['touchend', 'click', 'keydown'])('wakes the sound on the first %s, once', async (gesture) => {
    await happens('touchstart')
    expect(sound()).toBe('suspended')

    await happens(gesture)
    expect(sound()).toBe('running')

    await happens(gesture)
    expect(resume).toHaveBeenCalledOnce()
  })

  it('tries again on the next one when the browser did not take the first for a gesture', async () => {
    resume.mockImplementationOnce(() => new Promise<void>(() => {}))
    await happens('touchend')
    expect(sound()).toBe('suspended')

    await happens('touchend')
    expect(sound()).toBe('running')
  })

  it('is not stopped by a control that keeps its taps to itself', async () => {
    const swallow = (event: Event) => event.stopPropagation()
    document.body.addEventListener('click', swallow)
    await happens('click')
    document.body.removeEventListener('click', swallow)
    expect(sound()).toBe('running')
  })
})

describe("wakeAudioOnFirstGesture and the browser's own voice", () => {
  /** What the voice has been given and has not finished. */
  let queue: string[]
  let speak: ReturnType<typeof vi.fn>
  let stop: () => void

  /** On an iPhone the voice starts asleep: it drops what it is given, without a word, until it was used inside a click or a key press. */
  const visitFrom = (device: 'an iPhone' | 'a computer', { asleep = device === 'an iPhone' } = {}) => {
    // jsdom gives its browser the vendor of Safari.
    vi.stubGlobal('navigator', { vendor: navigator.vendor, maxTouchPoints: device === 'an iPhone' ? 5 : 0 })
    queue = []
    speak = vi.fn(({ text }: { text: string }) => {
      if (['click', 'keydown'].includes(window.event?.type ?? '')) asleep = false
      if (!asleep) queue.push(text)
    })
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      constructor(readonly text: string) {}
    })
    vi.stubGlobal('speechSynthesis', {
      get speaking() {
        return queue.length > 0
      },
      pending: false,
      speak,
      cancel: () => {
        queue = []
      }
    })
    stop = wakeAudioOnFirstGesture()
  }
  /** A reply comes some time after the tap that asked for it. */
  const reply = (text: string) => speechSynthesis.speak(new SpeechSynthesisUtterance(text))

  beforeEach(() => vi.stubGlobal('AudioContext', SafariAudioContext))
  afterEach(() => {
    stop()
    __resetAudioGraph()
    resume.mockClear()
    vi.unstubAllGlobals()
  })

  it.each(['click', 'keydown'])('wakes it on the first %s, with nothing left in front of the reply', async (gesture) => {
    visitFrom('an iPhone')
    await happens(gesture)

    reply('Hello')
    expect(queue).toEqual(['Hello'])
  })

  it('lets recorded tours start Web Audio without invoking the iOS system voice', async () => {
    visitFrom('an iPhone')
    stop()
    stop = wakeAudioOnFirstGesture({ browserVoice: false })
    await happens('touchend')
    await happens('click')
    await happens('keydown')
    expect(sound()).toBe('running')
    expect(speak).not.toHaveBeenCalled()

    // Selecting device speech later still lets the next gesture unlock it.
    stop()
    stop = wakeAudioOnFirstGesture({ browserVoice: true })
    await happens('click')
    reply('Hello')
    expect(queue).toEqual(['Hello'])
  })

  it('waits for the click when the touch before it woke only the sound', async () => {
    visitFrom('an iPhone')
    await happens('touchend')
    expect(sound()).toBe('running')
    reply('Too early')
    expect(queue).toEqual([])

    await happens('click')
    reply('Hello')
    expect(queue).toEqual(['Hello'])
  })

  it('never cuts off a reply, also while the sound stays asleep', async () => {
    resume.mockImplementation(() => new Promise<void>(() => {}))
    visitFrom('an iPhone', { asleep: false })
    reply('Hello')
    await happens('click')
    await happens('click')

    expect(sound()).toBe('suspended')
    expect(queue).toEqual(['Hello'])
  })

  it('leaves the voice of a computer alone: an empty sentence silences Chrome on Linux for good', async () => {
    visitFrom('a computer')
    await happens('click')
    expect(speak).not.toHaveBeenCalled()
  })
})
