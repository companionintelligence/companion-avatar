import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordScene, resumeForCapture, videoFormat } from './record'

class Track {
  readyState = 'live'
  onended: (() => void) | null = null
  stop = vi.fn()
}
class Stream {
  readonly tracks: Track[]
  constructor(tracks: Track[]) {
    this.tracks = tracks
  }
  getVideoTracks() {
    return this.tracks
  }
  getAudioTracks() {
    return this.tracks
  }
  getTracks() {
    return this.tracks
  }
}
class Recorder {
  static isTypeSupported = vi.fn((type: string) => type.startsWith('video/webm'))
  static current: Recorder
  onstop!: () => void
  ondataavailable!: (e: { data: Blob }) => void
  onerror!: () => void
  state = 'inactive'
  mimeType = 'video/webm;codecs=vp9,opus'
  readonly stream: Stream
  constructor(stream: Stream) {
    this.stream = stream
    Recorder.current = this
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    this.ondataavailable({ data: new Blob(['trailer'], { type: this.mimeType }) })
    this.onstop()
  }
}

function stage() {
  const audio = new Track(),
    camera = new Track()
  const destination = { stream: new Stream([audio]) }
  class Context {
    createMediaStreamDestination() {
      return destination
    }
  }
  vi.stubGlobal('AudioContext', Context)
  const mix = { context: new Context(), connect: vi.fn(), disconnect: vi.fn() }
  const canvas = { width: 1280, height: 720, captureStream: vi.fn(() => new Stream([camera])) }
  const begin = () => recordScene(canvas as unknown as HTMLCanvasElement, mix as unknown as GainNode, 'video/webm')
  return { begin, audio, camera, mix, destination }
}

describe('Local duet recording', () => {
  beforeEach(() => {
    vi.stubGlobal('MediaRecorder', Recorder)
    vi.stubGlobal('MediaStream', Stream)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  it('starts the audio clock before the first MP4 recording', async () => {
    const { mix } = stage()
    const context = Object.assign(mix.context, { state: 'suspended', resume: vi.fn(async () => undefined) })
    await resumeForCapture(context as unknown as AudioContext, new AbortController().signal)
    expect(context.resume).toHaveBeenCalledOnce()
  })
  it('can cancel while the audio context awaits permission', async () => {
    const { mix } = stage()
    const context = Object.assign(mix.context, { state: 'suspended', resume: () => new Promise(() => {}) })
    const control = new AbortController()
    const pending = resumeForCapture(context as unknown as AudioContext, control.signal)
    control.abort()
    await expect(pending).rejects.toThrow('cancelled')
  })
  it('prefers MP4 where available, falls back to WebM and hides unsupported recording', () => {
    expect(videoFormat()).toMatch(/^video\/webm/)
    expect(videoFormat('mp4')).toBeUndefined()
    expect(videoFormat('webm')).toMatch(/^video\/webm/)
    Recorder.isTypeSupported.mockReturnValueOnce(true)
    expect(videoFormat()).toMatch(/^video\/mp4/)
    vi.stubGlobal('MediaRecorder', undefined)
    expect(videoFormat()).toBeUndefined()
  })
  it('includes the final bytes before sharing a replay and removes only its own mix connection', async () => {
    const { begin, audio, camera, mix, destination } = stage()
    const take = begin()
    Recorder.current.ondataavailable({ data: new Blob(['clip']) })
    take.finish(true)
    const blob = await take.result
    expect(blob?.type).toBe('video/webm')
    expect(blob?.size).toBe(11)
    expect(mix.connect).toHaveBeenCalledWith(destination)
    expect(mix.disconnect).toHaveBeenCalledExactlyOnceWith(destination)
    expect(audio.stop).toHaveBeenCalledOnce()
    expect(camera.stop).toHaveBeenCalledOnce()
  })
  it('discards cancellation even if the player completes later', async () => {
    const { begin, camera } = stage()
    const take = begin()
    take.finish(false)
    take.finish(true)
    await expect(take.result).resolves.toBeNull()
    expect(camera.stop).toHaveBeenCalledOnce()
  })
  it('keeps the encoder running after the last source ends and accepts cancellation during that gap', async () => {
    vi.useFakeTimers()
    const take = stage().begin()
    take.finish(true)
    vi.advanceTimersByTime(200)
    expect(Recorder.current.state).toBe('recording')
    take.finish(false)
    vi.advanceTimersByTime(200)
    await expect(take.result).resolves.toBeNull()
    expect(Recorder.current.state).toBe('inactive')
  })
  it('releases both tracks if setup fails', () => {
    const { begin, audio, camera } = stage()
    camera.readyState = 'ended'
    expect(begin).toThrow('Missing media track')
    expect(camera.stop).toHaveBeenCalledOnce()
    expect(audio.stop).toHaveBeenCalledOnce()
  })
  it('rejects lost audio instead of offering a partial scene', async () => {
    const { begin, audio, camera } = stage()
    const take = begin()
    audio.onended?.()
    await expect(take.result).rejects.toThrow('Incomplete')
    expect(camera.stop).toHaveBeenCalledOnce()
  })
  it('stops long captures even when playback hangs', async () => {
    vi.useFakeTimers()
    const { begin, camera } = stage()
    const take = begin()
    vi.advanceTimersByTime(180000)
    await expect(take.result).rejects.toThrow('Incomplete')
    expect(camera.stop).toHaveBeenCalledOnce()
  })
})
