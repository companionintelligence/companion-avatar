import { offerCrisisHelp } from '@ci-avatar/core'

import type { Line, Phoneme } from './stage.mjs'
export type Mode = 'Ready' | 'Opening microphone' | 'Listening' | 'Thinking' | 'Speaking'
export const walkActions = ['Stay', 'Follow', 'Explore', 'Come', 'Closer', 'Front', 'Back', 'Left', 'Right'] as const
export type WalkAction = (typeof walkActions)[number]
type Events = {
  movement?: { mode: 'mixed' | 'only'; apply: (action: WalkAction) => void }
  state: (mode: Mode) => void
  caption: (name: string, text: string) => void
  error: (text: string) => void
  route: (s: string) => void
}
type Story = { id: string; name: string; voice: string }
type Packet = {
  error?: string
  query?: string
  route?: { served: string; id: string; reported: string }
  speech?: { rate: number; pcm: string; ipa: Phoneme[] }
  text?: string
  voice?: string
  done?: boolean
  ready?: boolean
  motion?: WalkAction
  local?: boolean
}
export async function* packets(stream: ReadableStream<Uint8Array>) {
  let tail = ''
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      tail += decoder.decode(value, { stream: true })
      const lines = tail.split('\n')
      tail = lines.pop()!
      for (const line of lines) if (line.trim()) yield JSON.parse(line) as Packet
    }
    tail += decoder.decode()
    if (tail.trim()) yield JSON.parse(tail) as Packet
  } finally {
    reader.releaseLock()
  }
}
function encode(pcm: Int16Array) {
  const bytes = new Uint8Array(pcm.buffer)
  let s = ''
  for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(s)
}
function request(id: string, session: string, input: object, signal: AbortSignal) {
  return fetch('/api/stories/turn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, session, ...input }),
    cache: 'no-store',
    signal
  })
}

export class LiveSession {
  private story: Story
  private events: Events
  private key = crypto.randomUUID()
  private abort?: AbortController
  private ctx?: AudioContext
  private movementSuperseded = false
  private stream?: MediaStream
  private capture?: AudioContext
  private worklet?: AudioWorkletNode
  private timer?: number
  private sources = new Set<AudioBufferSourceNode>()
  private schedule: Line[] = []
  private finished = false
  private mode: Mode = 'Ready'
  private start = 0
  detail = false
  constructor(story: Story, events: Events) {
    this.story = story
    this.events = events
  }
  frame = () => {
    const clock = this.ctx?.currentTime ?? 0
    return {
      clock,
      listen: this.mode === 'Listening',
      line: this.schedule.find((l) => l.start <= clock + 0.03 && l.end > clock),
      detail: this.detail
    }
  }
  private set(mode: Mode) {
    this.mode = mode
    this.events.state(mode)
  }
  private closeMic() {
    clearTimeout(this.timer)
    this.stream?.getTracks().forEach((t) => t.stop())
    this.worklet?.disconnect()
    this.stream = undefined
    this.worklet = undefined
    void this.capture?.close()
    this.capture = undefined
  }
  stop = () => {
    this.abort?.abort()
    this.abort = undefined
    this.closeMic()
    for (const s of this.sources) {
      s.onended = null
      s.stop()
      s.disconnect()
    }
    this.sources.clear()
    this.schedule = []
    this.start = 0
    this.set('Ready')
  }
  dispose() {
    this.stop()
    void this.ctx?.close()
  }
  // A newer floor selection or Stay wins even when speech recognition is slow.
  // Leave the conversational part of the original request and its audio intact.
  supersedeMovement() {
    this.movementSuperseded = true
  }
  private begin() {
    this.stop()
    this.movementSuperseded = false
    this.events.error('')
    this.abort = new AbortController()
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' })
    void this.ctx.resume()
    return this.abort.signal
  }
  async prepare(signal: AbortSignal) {
    const res = await request(this.story.id, this.key, { prepare: true }, signal)
    if (!res.ok || !res.body) throw Error('No Hub connection')
    for await (const part of packets(res.body)) if (part.ready) return
    throw Error('Waiting for beta-max')
  }
  async record() {
    const signal = this.begin()
    this.set('Opening microphone')
    this.timer = window.setTimeout(() => {
      this.stop()
      this.events.error('Microphone timed out. Type a question or retry.')
    }, 9000)
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, channelCount: 1 } })
      if (signal.aborted) {
        mic.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = mic
      const context = (this.capture = new AudioContext({ sampleRate: 16000 }))
      await context.resume()
      await context.audioWorklet.addModule('/story-mic.js')
      if (signal.aborted) return
      const node = (this.worklet = new AudioWorkletNode(context, 'story-mic'))
      node.port.onmessage = (e) => {
        if (signal.aborted) return
        if (e.data === 'limit') {
          this.stop()
          this.events.error('20 second limit. Please try a shorter question.')
          return
        }
        this.closeMic()
        void this.run({ pcm: encode(e.data) }, signal)
      }
      context.createMediaStreamSource(mic).connect(node).connect(context.destination)
      clearTimeout(this.timer)
      this.set('Listening')
    } catch {
      if (!signal.aborted) {
        this.stop()
        this.events.error('No microphone available. Check permission or type below.')
      }
    }
  }
  send() {
    if (this.mode === 'Listening') {
      this.set('Thinking')
      this.worklet?.port.postMessage('send')
    }
  }
  ask(text: string) {
    if (!text.trim()) return
    // Before the server is asked, so the card opens also when it cannot be reached.
    offerCrisisHelp(text)
    void this.run({ text: text.trim() }, this.begin())
  }
  private complete() {
    if (this.finished && !this.sources.size) {
      this.schedule = []
      this.start = 0
      this.set('Ready')
    }
  }
  private play(speech: NonNullable<Packet['speech']>, text: string, signal: AbortSignal) {
    const ctx = this.ctx!
    const pcm = new Int16Array(Uint8Array.from(atob(speech.pcm), (c) => c.charCodeAt(0)).buffer)
    const buffer = ctx.createBuffer(1, pcm.length, speech.rate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i] / 32768
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)
    const start = Math.max(ctx.currentTime + 0.013, this.start)
    const end = start + buffer.duration
    this.start = end + 0.045
    this.schedule.push({ start, end, text, ipa: speech.ipa })
    this.sources.add(source)
    source.onended = () => {
      source.disconnect()
      this.sources.delete(source)
      if (!signal.aborted) this.complete()
    }
    const show = () => {
      if (signal.aborted) return
      if (ctx.currentTime + 0.02 < start) {
        requestAnimationFrame(show)
        return
      }
      this.events.caption(this.story.name, text)
      this.set('Speaking')
    }
    source.start(start)
    show()
  }
  private async run(payload: object, signal: AbortSignal) {
    this.finished = false
    this.set('Thinking')
    let route = false,
      count = 0,
      done = false
    try {
      const movement = this.events.movement
      let moved = false,
        local = false
      const res = await request(
        this.story.id,
        this.key,
        movement ? { ...payload, walk: movement.mode } : payload,
        signal
      )
      if (!res.ok || !res.body) throw Error('No connection')
      for await (const part of packets(res.body)) {
        if (signal.aborted) return
        if (done) throw Error('Unexpected extra packet')
        // Typed words were looked at before they were sent. Recognised ones come back with or without an answer.
        if (part.query && 'pcm' in payload) offerCrisisHelp(part.query)
        if (part.error) {
          this.stop()
          this.events.error(part.error)
          return
        }
        if (part.query) this.events.caption('You', part.query)
        if (part.motion) {
          if (
            !part.query ||
            !movement ||
            !walkActions.includes(part.motion) ||
            moved ||
            route ||
            part.speech ||
            part.route
          )
            throw Error('Unexpected motion')
          moved = true
          if (!this.movementSuperseded) movement.apply(part.motion)
        }
        if (part.local) {
          if (!moved || !part.done || route || part.speech || part.route) throw Error('Unexpected local result')
          local = true
          done = true
          continue
        }
        if (movement?.mode === 'only' && (part.route || part.speech)) throw Error('Voice commands only')
        if (part.route) {
          this.events.route(part.route.served)
          route = true
        }
        if (part.speech && part.text) {
          if (!route || part.voice !== this.story.voice) throw Error('Unexpected voice')
          this.play(part.speech, part.text, signal)
          count++
        }
        if (part.done) done = true
      }
      if (!done || (!count && !local)) throw Error('Disconnected')
      this.finished = true
      this.complete()
    } catch {
      if (!signal.aborted) {
        this.stop()
        this.events.error('Connection lost. Please try again.')
      }
    }
  }
}
