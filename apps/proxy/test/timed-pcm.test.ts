import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveConfig } from '../src/config.js'
import { TIMED_PCM, timedPcmStream } from '../src/routes/timedPcm.js'
import { createApp } from '../src/server.js'
import { warmTimedSpeech } from '../src/upstreams/headtts.js'

const timings = { words: ['café\n再见'], wtimes: [0], wdurations: [30], visemes: ['aa'], vtimes: [0], vdurations: [30] }
const accept = TIMED_PCM + ', application/json'

function wav(rate = 24000, frames = 4) {
  const bytes = Buffer.alloc(44 + frames * 2)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(rate, 24)
  bytes.writeUInt32LE(rate * 2, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(frames * 2, 40)
  if (frames >= 4) [-32768, -1, 10, 32767].forEach((n, i) => bytes.writeInt16LE(n, 44 + 2 * i))
  return bytes
}

function result(bytes: Buffer) {
  return { audioBase64: bytes.toString('base64'), contentType: 'audio/wav', timings }
}

async function request(bytes: Buffer, accepts?: string) {
  vi.stubEnv('APP_TTS_UPSTREAM', 'headtts')
  vi.stubEnv('APP_ALLOWED_ORIGINS', 'https://avatar.example')
  const upstream = vi.fn(async () => Response.json({ audio: bytes.toString('base64'), timings }))
  vi.stubGlobal('fetch', upstream)
  const response = await createApp().request('/api/tts/timed', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://avatar.example',
      ...(accepts ? { Accept: accepts } : {})
    },
    body: JSON.stringify({ text: 'Hello', format: 'wav' })
  })
  expect(upstream).toHaveBeenCalledTimes(1)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(response.headers.get('vary')).toMatch(/Accept/i)
  expect(response.headers.get('vary')).toMatch(/Origin/i)
  return response
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('POST /api/tts/timed negotiation', () => {
  it.each([8000, 24000, 48000])('frames UTF-8 metadata and unchanged signed samples at %i Hz', async rate => {
    const bytes = wav(rate)
    const response = await request(bytes, accept)
    expect(response.headers.get('content-type')).toBe(TIMED_PCM)
    expect(response.headers.get('x-accel-buffering')).toBe('no')
    const reader = response.body!.getReader()
    const line = Buffer.from((await reader.read()).value!).toString('utf8')
    expect(line.indexOf('\n')).toBe(line.length - 1)
    expect(JSON.parse(line)).toEqual({ rate, frames: 4, timings })
    expect(Buffer.from((await reader.read()).value!)).toEqual(bytes.subarray(44))
    expect((await reader.read()).done).toBe(true)
  })

  it.each([undefined, '*/*', 'audio/*', 'application/json', TIMED_PCM + ';q=0', TIMED_PCM + ';q=0.1, application/json'])(
    'preserves legacy JSON for Accept %s', async header => {
      const bytes = wav()
      const response = await request(bytes, header)
      expect(response.headers.get('content-type')).toContain('application/json')
      expect(await response.json()).toEqual({ audio: bytes.toString('base64'), contentType: 'audio/wav', timings })
    }
  )

  it.each([
    TIMED_PCM, TIMED_PCM + ', application/json;face=arkit52-v1',
    TIMED_PCM + ';face=arkit52-v1;q=0, ' + TIMED_PCM,
    TIMED_PCM + ';face=arkit52-v10'
  ])('keeps %s audio-only and ignores upstream track handles', async header => {
    vi.stubEnv('APP_FACE_SOCKET', '/tmp/no-june-socket')
    const audio = result(wav(24000, 2400))
    const data = { ...audio, timings: { ...timings, faceId: 'f'.repeat(32) } }
    const stream = timedPcmStream(data, header)!
    const reader = stream.getReader()
    const line = Buffer.from((await reader.read()).value!).toString()
    expect(JSON.parse(line).timings).toEqual(timings)
    expect((await reader.read()).value).toHaveLength(4800)
  })

  it('preserves the original response when the WAV layout is unsupported', async () => {
    const bytes = wav()
    bytes.write('LIST', 36)
    const response = await request(bytes, accept)
    expect(await response.json()).toEqual({ audio: bytes.toString('base64'), contentType: 'audio/wav', timings })
  })

  it('keeps incomplete or invalid timing channels on the legacy path', () => {
    const audio = result(wav())
    for (const patch of [{ wtimes: [] }, { wdurations: [-1] }, { visemes: undefined }, { vtimes: [Infinity] }]) {
      expect(timedPcmStream({ ...audio, timings: { ...timings, ...patch } }, accept)).toBeNull()
    }
    const wordsOnly = { words: ['test'], wtimes: [0], wdurations: [1] }
    expect(timedPcmStream({ ...audio, timings: wordsOnly }, accept)).not.toBeNull()
  })

  it.each([0, 4, 8, 12, 16, 20, 22, 28, 32, 34, 36, 40])('rejects invalid WAV fields at byte %i', offset => {
    const bytes = wav()
    bytes[offset] ^= 3
    expect(timedPcmStream(result(bytes), accept)).toBeNull()
  })

  it('rejects truncated, odd, non-WAV and oversized data and metadata', () => {
    const odd = wav().subarray(0, 49)
    odd.writeUInt32LE(41, 4)
    odd.writeUInt32LE(5, 40)
    for (const bytes of [odd, wav(7999), wav(48001), wav(8000, 0), wav(8000, 960001), wav().subarray(0, 16)]) {
      expect(timedPcmStream(result(bytes), accept)).toBeNull()
    }
    const audio = result(wav())
    expect(timedPcmStream({ ...audio, contentType: 'audio/mpeg' }, accept)).toBeNull()
    expect(timedPcmStream({ ...audio, audioBase64: audio.audioBase64 + '!!!!' }, accept)).toBeNull()
    expect(timedPcmStream({ ...audio, timings: { ...timings, words: ['字'.repeat(22000)] } }, accept)).toBeNull()
    expect(timedPcmStream(result(wav(8000, 960000)), accept)).not.toBeNull()
  })
})

describe('optional boot synthesis', () => {
  const config = resolveConfig({ APP_TTS_UPSTREAM: 'headtts', APP_TTS_URL: 'http://headtts:8080', APP_TTS_VOICE: 'af_heart' })

  it('sends one fixed line to the configured sidecar and discards the response', async () => {
    const cancel = vi.fn()
    const response = new Response(new ReadableStream({ cancel }))
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => response)
    vi.stubGlobal('fetch', fetch)
    vi.stubEnv('APP_WARM_TIMED_SPEECH', 'true')
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    createApp()
    expect(fetch).not.toHaveBeenCalled()
    await warmTimedSpeech(config)
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('http://headtts:8080/v1/synthesize')
    expect(init.redirect).toBe('error')
    expect(JSON.parse(init.body as string)).toEqual({ input: 'Ready.', voice: 'af_heart', language: 'en-us', audioEncoding: 'wav' })
    expect(timeout).toHaveBeenCalledWith(15000)
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('stays off by default and skips remote endpoints, credentials and other providers', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.stubEnv('APP_WARM_TIMED_SPEECH', undefined)
    await warmTimedSpeech(config)
    vi.stubEnv('APP_WARM_TIMED_SPEECH', 'true')
    await warmTimedSpeech({ ...config, ttsUpstream: 'cosyvoice' })
    for (const ttsUrl of ['https://example.org', 'http://localhost.example.org', 'http://user@localhost', 'file:///local', 'invalid']) {
      await warmTimedSpeech({ ...config, ttsUrl })
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('honours a shorter deadline and treats failure as nonfatal', async () => {
    vi.stubEnv('APP_WARM_TIMED_SPEECH', 'true')
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('starting')))
    await expect(warmTimedSpeech({ ...config, requestTimeoutMs: 500 })).resolves.toBeUndefined()
    expect(timeout).toHaveBeenCalledWith(500)
  })
})

describe('optional timed speech lead reduction', () => {
  // One quarter second of padding and a soft, negative first sample.
  const cues = {
    words: ['Hello'], wtimes: [250], wdurations: [250],
    visemes: ['sil', 'aa'], vtimes: [0, 250], vdurations: [250, 250]
  }
  async function render(track = cues, first = 6000, enabled = true) {
    vi.stubEnv('APP_TRIM_TIMED_SILENCE', enabled ? 'true' : undefined)
    const bytes = wav(24000, 12000).fill(0, 44)
    bytes.writeInt16LE(-5, 44 + first * 2)
    bytes.writeInt16LE(1245, 44 + 6001 * 2)
    const reader = timedPcmStream({ ...result(bytes), timings: track }, accept)!.getReader()
    const meta = JSON.parse(Buffer.from((await reader.read()).value!).toString())
    const samples = Buffer.from((await reader.read()).value!)
    return { meta, samples, source: bytes.subarray(44) }
  }

  it('keeps 25 ms ahead of the first signal and shifts the two cue tracks together', async () => {
    const { meta, samples, source } = await render()
    expect(meta.frames).toBe(6600)
    expect(samples.equals(source.subarray(5400 * 2))).toBe(true)
    expect(meta.timings).toEqual({ ...cues, wtimes: [25], vtimes: [0, 25], vdurations: [25, 250] })
    expect(cues.vdurations[0]).toBe(250)
  })

  it('stops before soft audio, even when the silence label continues', async () => {
    const { meta, samples, source } = await render({ ...cues, words: [], wtimes: [], wdurations: [] }, 2400)
    expect(meta.frames).toBe(10200)
    expect(samples.equals(source.subarray(1800 * 2))).toBe(true)
    expect(meta.timings.vtimes).toEqual([0, 175])
  })

  it('retains the rest of long pauses after scanning at most 300 ms', async () => {
    const audio = wav(24000, 24000).fill(0, 44)
    audio.writeInt16LE(-2000, 44 + 12000 * 2)
    const track = { ...cues, wtimes: [500], vtimes: [0, 500], vdurations: [500, 250] }
    vi.stubEnv('APP_TRIM_TIMED_SILENCE', 'true')
    const input = { ...result(audio), timings: track }
    const reader = timedPcmStream(input, accept)!.getReader()
    const meta = JSON.parse(Buffer.from((await reader.read()).value!).toString())
    expect(meta.timings.vdurations).toEqual([225, 250])
    expect(meta.timings.wtimes).toEqual([225])
    expect(meta.frames).toBe(17400)
    expect(timedPcmStream(input, 'application/json')).toBeNull()
  })

  it('preserves original PCM by default and skips short, ambiguous or overlapping cues', async () => {
    const original = await render(cues, 6000, false)
    expect(original.samples.equals(original.source)).toBe(true)
    for (const track of [
      { ...cues, visemes: ['PP', 'aa'] }, { ...cues, vtimes: [0, 210] },
      { ...cues, wtimes: [10] }, { ...cues, vdurations: [45, 250] }
    ]) {
      const { meta, samples, source } = await render(track)
      expect(meta.timings).toEqual(track)
      expect(samples.equals(source)).toBe(true)
    }
  })
})
