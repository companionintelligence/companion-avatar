import { afterEach, describe, expect, it, vi } from 'vitest'
import { FaceTrack, faceMode, mixSpeech } from './neuralSpeech'

const id = 'f'.repeat(32)
const frame = new Float32Array(52).fill(0.12)
const timed = { 'viseme:aa': 1, 'viseme:O': 0.93 }
const headers = { 'Content-Type': 'application/octet-stream', 'Content-Length': '156' }

afterEach(() => vi.unstubAllGlobals())

describe('June speech calibration', () => {
  it('defaults June in Bay 07 to hybrid, retaining explicit controls and other rooms', () => {
    expect(faceMode('?env=retrofutura', true)).toBe('hybrid')
    expect(faceMode('', true)).toBe('hybrid')
    expect(faceMode('?face=timed', true)).toBe('timed')
    expect(faceMode('?face=neural', true)).toBe('neural')
    expect(faceMode('?face=off', true)).toBeUndefined()
    expect(faceMode('', false)).toBeUndefined()
    expect(faceMode('?env=retrofutura')).toBeUndefined()
    expect(faceMode('?face=0')).toBeUndefined()
    expect(faceMode('?face=hybrid')).toBe('hybrid')
  })
  it('softens peaks, lifts weak attacks and increases neural jaw range', () => {
    const a = mixSpeech('timed', { 'viseme:aa': 1 }, null, 1)
    expect(a['viseme:aa']).toBe(0.55)
    const quiet = mixSpeech('timed', { 'viseme:aa': 0.1 }, null, 0.5)
    expect(quiet['viseme:aa']).toBeGreaterThan(0.1 * 0.55 * 0.5)
    const b = mixSpeech('neural', timed, frame, 1)
    expect(b.jawOpen).toBeCloseTo(0.348)
    expect(b['viseme:aa']).toBeUndefined()
    const c = mixSpeech('hybrid', timed, frame, 1)
    expect(c['viseme:aa'] + c['viseme:O']).toBeLessThan(0.5)
    expect(c.jawOpen).toBeLessThan(b.jawOpen)
    expect(c.jawOpen).toBeGreaterThan(0)
  })
  it('resolves a closure even during a vowel, never writes upper face or nose and releases silence', () => {
    const v = mixSpeech('hybrid', { ...timed, 'viseme:PP': 1 }, frame, 1)
    expect(Object.entries(v).filter(([, n]) => n > 0)).toEqual([['viseme:PP', 1]])
    expect(Object.keys(v).some((k) => /eye|brow|nose|tongue/i.test(k))).toBe(false)
    expect(Object.values(mixSpeech('hybrid', timed, frame, 0)).every((x) => x === 0)).toBe(true)
    expect(mixSpeech('timed', { 'viseme:KK': 1 }, null, 1)['viseme:kk']).toBeGreaterThan(0)
  })
  it('fades consonants continuously as neural-only frames take over', () => {
    const consonants = { 'viseme:FF': 1, 'viseme:PP': 0.7 }
    const late = mixSpeech('neural', consonants, frame, 1, 0.999)
    const end = mixSpeech('neural', consonants, frame, 1, 1)
    expect(late['viseme:FF']).toBeLessThan(0.001)
    expect(late['viseme:PP']).toBeLessThan(0.001)
    expect(late.jawOpen).toBeCloseTo(end.jawOpen, 2)
  })
  it('falls back to timed shapes without a usable frame and clamps malformed values', () => {
    expect(mixSpeech('hybrid', timed, null, 1)).toEqual(mixSpeech('timed', timed, null, 1))
    const values = mixSpeech('hybrid', timed, Array(52).fill(Infinity), 0.4)
    expect(Object.values(values).every((n) => n >= 0 && n <= 1)).toBe(true)
  })
})

describe('per-utterance face stream', () => {
  it('uses complete frames while downloading and catches up without playing old controls', async () => {
    let sink!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        sink = controller
      }
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { headers })))
    const track = new FaceTrack('hybrid')
    const done = track.load(id, 0.1, new AbortController().signal)
    sink.enqueue(new Uint8Array(51).fill(255))
    await new Promise((r) => setTimeout(r, 0))
    expect(track.sample(0)).toBeNull()
    sink.enqueue(new Uint8Array(53))
    await new Promise((r) => setTimeout(r, 0))
    expect(track.sample(1 / 60)?.weights[24]).toBeCloseTo(0.5)
    expect(track.sample(0.075)).toBeNull()
    sink.enqueue(new Uint8Array(52).fill(40))
    sink.close()
    await done
    expect(track.sample(0.08)?.weights[24]).toBeCloseTo(40 / 255)
    expect(track.sample(0.1)).toBeNull()
    expect(track.sample(-1)).toBeNull()
    expect(new FaceTrack('hybrid').sample(0.08)).toBeNull()
  })
  it('ignores third-party locations, aborts and malformed responses', async () => {
    const fetcher = vi.fn().mockImplementation(async () => new Response(new Uint8Array(52), { headers }))
    vi.stubGlobal('fetch', fetcher)
    const track = new FaceTrack('hybrid')
    const controller = new AbortController()
    await track.load('https://example.org', 0.1, controller.signal)
    await track.load(id, 16, controller.signal)
    expect(fetcher).not.toHaveBeenCalled()
    await track.load(id, 0.1, controller.signal)
    expect(track.sample(0)).toBeNull()
    controller.abort()
    await track.load(id, 0.1, controller.signal)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher).toHaveBeenCalledWith(
      '/api/tts/face/' + id,
      expect.objectContaining({ redirect: 'error', mode: 'same-origin' })
    )
  })
})
