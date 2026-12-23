import { describe, expect, it, vi } from 'vitest'
import type { SharedAudioGraph } from './audioGraph'
import { openTimedStream, playTimedStream } from './timedStream'

const format = { rate: 8000, frames: 644, timings: { words: ['été'], wtimes: [0], wdurations: [80] } }
const line = (fields = {}) => new TextEncoder().encode(JSON.stringify({ ...format, ...fields }) + '\n')

function fixture() {
  let input!: ReadableStreamDefaultController<Uint8Array>
  const cancel = vi.fn()
  const signal = new AbortController()
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      input = c
    },
    cancel
  })
  const pending = openTimedStream(stream, signal.signal)
  const tracks: { onended: () => void; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = []
  const samples: Float32Array[] = []
  const context = {
    state: 'running',
    currentTime: 0.5,
    createGain: () => ({ gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }),
    createBuffer(_channels: number, n: number) {
      const arr = new Float32Array(n)
      samples.push(arr)
      return { getChannelData: () => arr }
    },
    createBufferSource() {
      const t = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn(), onended: () => {} }
      tracks.push(t)
      return t
    }
  }
  const graph = { context, analyser: null } as unknown as SharedAudioGraph
  const start = vi.fn()
  const gap = vi.fn()
  const play = async () => playTimedStream(await pending, graph, 0.5, start, gap)
  return { play, input, cancel, signal, pending, tracks, context, start, gap, samples }
}

describe('timed PCM frames', () => {
  it.each([
    { rate: 48001 },
    { rate: 7999 },
    { frames: 0 },
    { frames: 960001 },
    { frames: 0.3 },
    { timings: { ...format.timings, wtimes: [-10] } },
    { timings: { ...format.timings, visemes: ['aa'] } }
  ])('rejects an unsafe stream %j', async (fields) => {
    const f = fixture()
    f.input.enqueue(line(fields))
    await expect(f.pending).rejects.toThrow('metadata')
    expect(f.cancel).toHaveBeenCalledOnce()
  })
  it('cancels a pending metadata read', async () => {
    const f = fixture()
    f.signal.abort()
    await expect(f.pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(f.cancel).toHaveBeenCalledOnce()
  })
  it('limits a missing delimiter', async () => {
    const f = fixture()
    f.input.enqueue(new Uint8Array(65536))
    await expect(f.pending).rejects.toThrow('Oversized')
  })
  it.each([1, 3])('rejects an incorrect %i byte frame', async (count) => {
    const f = fixture()
    f.input.enqueue(line({ frames: 1 }))
    f.input.enqueue(new Uint8Array(count))
    f.input.close()
    await expect(f.play()).rejects.toThrow(/Truncated|Extra/)
    for (const track of f.tracks) expect(track.stop).toHaveBeenCalledOnce()
  })
  it('reads split UTF-8 and signed PCM, starts before EOF and moves the cue clock on underrun', async () => {
    const f = fixture()
    const header = line()
    const split = header.indexOf(195) + 1
    f.input.enqueue(header.slice(0, split))
    f.input.enqueue(new Uint8Array([...header.slice(split), 0]))
    expect((await f.pending).timings).toEqual(format.timings)
    const done = f.play()
    const rest = new Uint8Array(1279)
    rest.set([128, 255, 127])
    f.input.enqueue(rest)
    await vi.waitFor(() => expect(f.start).toHaveBeenCalledWith(0.5))
    expect(f.samples[0][0]).toBe(-1)
    expect(f.samples[0][1]).toBe(32767 / 32768)
    f.tracks[0].onended()
    f.context.currentTime = 0.7
    f.input.enqueue(new Uint8Array(8))
    f.input.close()
    await vi.waitFor(() => expect(f.tracks).toHaveLength(2))
    expect(f.gap.mock.calls[0][0]).toBeCloseTo(0.12)
    expect(f.tracks[1].start).toHaveBeenCalledWith(0.7)
    expect(f.samples[1]).toHaveLength(4)
    f.tracks[1].onended()
    await done
    expect(f.start).toHaveBeenCalledOnce()
  })
  it('does not wait for a gesture after a stop', async () => {
    const f = fixture()
    const resume = vi.fn(() => new Promise<void>(() => {}))
    Object.assign(f.context, { state: 'suspended', resume })
    f.input.enqueue(line())
    const done = f.play()
    await vi.waitFor(() => expect(resume).toHaveBeenCalledOnce())
    f.signal.abort()
    await expect(done).rejects.toMatchObject({ name: 'AbortError' })
    expect(f.start).not.toHaveBeenCalled()
  })
  it.each(['suspended', 'interrupted'])('wakes a context that is %s', async (state) => {
    const f = fixture()
    const resume = vi.fn(async () => Object.assign(f.context, { state: 'running' }))
    Object.assign(f.context, { state, resume })
    f.input.enqueue(line())
    f.input.enqueue(new Uint8Array(1280))
    void f.play().catch(() => {})
    await vi.waitFor(() => expect(f.start).toHaveBeenCalledOnce())
    f.signal.abort()
  })
  it('stops a full queue while waiting for playback capacity', async () => {
    const f = fixture()
    f.input.enqueue(line({ frames: 80000 }))
    f.input.enqueue(new Uint8Array(160000))
    const done = f.play()
    await vi.waitFor(() => expect(f.tracks).toHaveLength(6))
    f.signal.abort()
    await expect(done).rejects.toMatchObject({ name: 'AbortError' })
    for (const t of f.tracks) expect(t.stop).toHaveBeenCalledOnce()
    expect(f.cancel).toHaveBeenCalledOnce()
  })
})
