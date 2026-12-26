import { afterEach, describe, expect, it, vi } from 'vitest'
import { DuetPlayer, readScript, type Cast } from './audio'

vi.mock('@ci-avatar/core/components/duet', () => ({ recordingOf: vi.fn() }))

const rows = [
  { speaker: 1, text: 'Where do we start?', audio: 'question.wav' },
  { speaker: 2, text: 'Right here.', audio: 'answer.wav' }
]
const tracks = rows.map((row) => new File(['audio'], row.audio))

describe('local dialogue', () => {
  it('uses the named File object even when selected out of order', () => {
    const lines = readScript(JSON.stringify(rows), [...tracks].reverse())
    expect(lines.map((line) => line.part)).toEqual([0, 1])
    expect(lines[1].track).toBe(tracks[1])
  })

  it('rejects missing or duplicate tracks, remote names and invalid roles', () => {
    const text = JSON.stringify(rows)
    expect(() => readScript(text, tracks.slice(1))).toThrow(/matching/)
    expect(() => readScript(text, [...tracks, tracks[0]])).toThrow(/matching/)
    expect(() => readScript(text.replace('answer.wav', 'https://host/file.wav'), tracks)).toThrow(/matching/)
    expect(() => readScript(text.replace('"speaker":1', '"speaker":9'), tracks)).toThrow(/speaker/)
    expect(() => readScript(JSON.stringify([rows[0], rows[0]]), tracks)).toThrow(/each presenter/)
    expect(() => readScript('broken', tracks)).toThrow(/JSON/)
    expect(() => readScript(JSON.stringify(Array(13).fill(rows[0])), tracks)).toThrow(/twelve/)
  })
})

class Source {
  connect = vi.fn()
  disconnect = vi.fn()
  start = vi.fn()
  stop = vi.fn()
  onended?: () => void
}

class Clock {
  readonly options: AudioContextOptions
  constructor(options: AudioContextOptions) {
    this.options = options
  }
  currentTime = 1
  sources: Source[] = []
  createGain = () => ({ connect: vi.fn() })
  createAnalyser = () => ({ connect: vi.fn() })
  decodeAudioData = vi.fn(async () => ({ duration: 2 }))
  resume = async () => {}
  close = vi.fn()
  createBufferSource() {
    const source = new Source()
    this.sources.push(source)
    return source
  }
}

function player() {
  vi.stubGlobal('AudioContext', Clock)
  vi.stubGlobal('fetch', vi.fn())
  const session = new DuetPlayer()
  const clock = session.context as unknown as Clock
  const lines = readScript(JSON.stringify(rows), tracks)
  const prepare = (signal = new AbortController().signal) => session.prepare(lines, [{}, {}] as Cast, signal)
  return { session, clock, prepare }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('decodes both parts onto a 48 kHz clock for MP4 capture', () => {
  expect(player().clock.options.sampleRate).toBe(48000)
})

it('follows the audio clock, gives the listener a silent mouth and leaves a gap between the parts', async () => {
  const { session, clock, prepare } = player()
  await prepare()
  expect(fetch).not.toHaveBeenCalled()
  const finished = session.play()
  await Promise.resolve()
  const [one, two] = clock.sources
  expect(one.start).toHaveBeenCalledWith(1.15)
  expect(two.start.mock.calls[0][0]).toBeCloseTo(3.39)
  clock.currentTime = 2
  expect(session.active).toBe(0)
  expect(session.speech(0).actions.getCurrentSpeechInfo().text).toBe(rows[0].text)
  expect(session.speech(1).actions.getCurrentSpeechInfo().text).toBe('')
  clock.currentTime = 3.2
  expect(session.active).toBeUndefined()
  clock.currentTime = 4
  expect(session.active).toBe(1)
  two.onended?.()
  expect(await finished).toBe(true)
  expect(session.active).toBeUndefined()
  expect(one.disconnect).toHaveBeenCalledOnce()
})

it('interrupts both scheduled sources, tolerates a late callback and stops during audio unlock', async () => {
  const { session, clock, prepare } = player()
  await prepare()
  const first = session.play()
  await Promise.resolve()
  const stale = clock.sources[1].onended!
  session.stop()
  expect(await first).toBe(false)
  for (const source of clock.sources) expect(source.stop).toHaveBeenCalledOnce()
  const second = session.play()
  await Promise.resolve()
  stale()
  clock.currentTime = 1.5
  expect(session.active).toBe(0)
  session.stop()
  expect(await second).toBe(false)
  const third = session.play()
  session.dispose()
  expect(await third).toBe(false)
  expect(clock.sources).toHaveLength(4)
  expect(clock.close).toHaveBeenCalledOnce()
})

it('rejects an oversized, unreadable or cancelled take and never replays stale lines', async () => {
  const { session, clock, prepare } = player()
  await prepare()
  clock.decodeAudioData.mockResolvedValueOnce({ duration: 31 })
  await expect(prepare()).rejects.toThrow(/30 seconds/)
  expect(await session.play()).toBe(false)
  clock.decodeAudioData.mockRejectedValueOnce(new Error('unreadable track'))
  await expect(prepare()).rejects.toThrow(/unreadable/)
  const controller = new AbortController()
  const take = prepare(controller.signal)
  controller.abort()
  await expect(take).rejects.toThrow()
  expect(await session.play()).toBe(false)
})
