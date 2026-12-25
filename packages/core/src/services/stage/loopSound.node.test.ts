import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { __resetAudioGraph } from '../tts/audioGraph'
import { playLoop } from './loopSound'

const param = () => ({ value: 0, setTargetAtTime: vi.fn() })
const node = () => {
  const made = { connect: vi.fn((next: unknown) => next), disconnect: vi.fn() }
  return made
}

let sources: ReturnType<typeof source>[] = []
let gains: { gain: ReturnType<typeof param> }[] = []
let panners: { positionX: { value: number }; positionY: { value: number }; positionZ: { value: number } }[] = []
const source = () => ({
  ...node(),
  buffer: undefined as unknown,
  loop: false,
  loopStart: 0,
  loopEnd: 0,
  start: vi.fn(),
  stop: vi.fn()
})

class Context {
  state = 'running'
  currentTime = 3
  destination = {}
  createGain() {
    const gain = { ...node(), gain: param() }
    gains.push(gain)
    return gain
  }
  createPanner() {
    const panner = { ...node(), positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 } }
    panners.push(panner)
    return panner
  }
  createBufferSource() {
    const made = source()
    sources.push(made)
    return made
  }
  decodeAudioData = () => Promise.resolve({ duration: 24.62 })
}

let page: EventTarget & { hidden: boolean }
let answer: (response: Response) => void
beforeEach(() => {
  ;[sources, gains, panners] = [[], [], []]
  __resetAudioGraph()
  page = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('AudioContext', Context)
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  __resetAudioGraph()
})
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

const at = { x: 1.6, y: 1, z: -1.2 }

test('a loop starts past the silence of its file, and turns round before the silence at the end', async () => {
  playLoop({ src: '/hum.mp3', loop: 24, volume: 0.4 }, at)
  answer(new Response(new ArrayBuffer(4)))
  await settle()
  const [hum] = sources
  expect(hum).toMatchObject({ loop: true, loopStart: 0.1, loopEnd: 24.1 })
  expect(hum.start).toHaveBeenCalledWith(0, 0.1)
  expect(panners[0]).toMatchObject({ positionX: { value: 1.6 }, positionY: { value: 1 }, positionZ: { value: -1.2 } })
  expect(gains[0].gain.setTargetAtTime).toHaveBeenLastCalledWith(0.4, 3, expect.any(Number))
})

test('it is turned down while somebody speaks, even when that began before it had loaded', async () => {
  const hum = playLoop({ src: '/hum.mp3', loop: 24, volume: 0.5 }, at)
  hum.level(0.3)
  expect(gains[0].gain.setTargetAtTime).not.toHaveBeenCalled()
  answer(new Response(new ArrayBuffer(4)))
  await settle()
  expect(gains[0].gain.setTargetAtTime).toHaveBeenLastCalledWith(0.15, 3, expect.any(Number))
  hum.level(1)
  expect(gains[0].gain.setTargetAtTime).toHaveBeenLastCalledWith(0.5, 3, expect.any(Number))
})

test('it is silent while the page is hidden, and back at its own level afterwards', async () => {
  const hum = playLoop({ src: '/hum.mp3', loop: 24, volume: 0.5 }, at)
  answer(new Response(new ArrayBuffer(4)))
  await settle()
  const turn = gains[0].gain.setTargetAtTime
  const see = (hidden: boolean) => {
    page.hidden = hidden
    page.dispatchEvent(new Event('visibilitychange'))
  }
  see(true)
  expect(turn).toHaveBeenLastCalledWith(0, 3, expect.any(Number))
  hum.level(0.3)
  expect(turn).toHaveBeenLastCalledWith(0, 3, expect.any(Number))
  see(false)
  expect(turn).toHaveBeenLastCalledWith(0.15, 3, expect.any(Number))
  hum.stop()
  turn.mockClear()
  see(true)
  see(false)
  expect(turn).not.toHaveBeenCalled()
})

test('something switched off before its sound had loaded stays silent', async () => {
  const hum = playLoop({ src: '/hum.mp3', loop: 24 }, at)
  hum.stop()
  answer(new Response(new ArrayBuffer(4)))
  await settle()
  expect(sources).toEqual([])
})

test('a missing file costs the sound and nothing else', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  playLoop({ src: '/gone.mp3', loop: 24 }, at)
  answer(new Response('', { status: 404 }))
  await settle()
  expect(sources).toEqual([])
  expect(String(warn.mock.calls[0][1])).toContain('/gone.mp3 answered 404')
})

test('without audio there is silence, and nothing to break', () => {
  vi.stubGlobal('AudioContext', undefined)
  const hum = playLoop({ src: '/hum.mp3', loop: 24 }, at)
  hum.level(0.5)
  hum.stop()
  expect(fetch).not.toHaveBeenCalled()
})
