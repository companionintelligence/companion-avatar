import { useSimpleStore } from '@hexafield/simple-store/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AvatarState } from '../../components/scene/avatar/avatarState'
import { characterName } from '../characters'
import { askConsent, consentApplies, useVoiceBlocked, voiceDestination } from '../consent/remoteConsent'
import { getAudioGraph } from '../tts/audioGraph'
import { beginTurn } from '../telemetry/latency'
import type { AgentService } from '../useAgent'
import { transcribeRemote } from './remoteStt'

const RATE = 16000
const loaded = new WeakMap<AudioContext, Promise<void>>()

function loadMicrophone(context: AudioContext) {
  let ready = loaded.get(context)
  if (!ready) {
    ready = context.audioWorklet.addModule(new URL('./june-mic.worklet.js?no-inline', import.meta.url))
    loaded.set(context, ready)
    ready.catch(() => loaded.delete(context))
  }
  return ready
}

// Common capture rates can go straight to Whisper without creating and
// scheduling a second Web Audio graph on the critical path after release.
// 7 kHz Blackman-windowed sinc. Each phase is normalized for unity DC gain.
const filters = new Map<number, Float32Array[]>()
const radius = 48
function kernels(rate: number) {
  let bank = filters.get(rate)
  if (!bank) {
    // 44,100 / 16,000 = 441 / 160. At 48 kHz every sample is on phase zero.
    const phases = rate === 44100 ? 160 : 1
    bank = Array.from({ length: phases }, (_, phase) => {
      const taps = new Float32Array(2 * radius + 1)
      let sum = 0
      for (let i = 0; i < taps.length; i++) {
        const x = i - radius - phase / phases
        const t = Math.PI * x / radius
        const window = Math.abs(x) > radius ? 0 : .42 + .5 * Math.cos(t) + .08 * Math.cos(2 * t)
        const angle = 2 * Math.PI * 7000 * x / rate
        sum += taps[i] = window * (angle === 0 ? 1 : Math.sin(angle) / angle)
      }
      for (let i = 0; i < taps.length; i++) taps[i] /= sum
      return taps
    })
    filters.set(rate, bank)
  }
  return bank
}

function downsample(frames: Float32Array[], count: number, rate: number) {
  const bank = kernels(rate)
  const source = new Float32Array(count + 2 * radius)
  let index = radius
  for (const frame of frames) {
    source.set(frame, index)
    index += frame.length
  }
  const step = rate === 44100 ? 441 : 3
  const out = new Float32Array(Math.round(count * RATE / rate))
  for (let i = 0; i < out.length; i++) {
    const pos = i * step
    const offset = Math.floor(pos / bank.length)
    const taps = bank[pos % bank.length]
    let sum = 0
    for (let j = 0; j < taps.length; j++) sum += source[offset + j] * taps[j]
    out[i] = sum
  }
  return out.buffer
}

export async function voicePCM(frames: Float32Array[], rate: number): Promise<ArrayBuffer> {
  const count = frames.reduce((n, frame) => n + frame.length, 0)
  if (count < rate / 8) throw new Error('Please speak a little longer')
  // Some mobile capture paths already provide the exact rate Whisper accepts.
  // Preserve channel samples in a new buffer without a second audio graph.
  if (rate === RATE) {
    const pcm = new Float32Array(count)
    let pos = 0
    for (const frame of frames) {
      pcm.set(frame, pos)
      pos += frame.length
    }
    return pcm.buffer
  }
  if (rate === 48000 || rate === 44100) return downsample(frames, count, rate)
  const converter = new OfflineAudioContext(1, Math.round((count * RATE) / rate), RATE)
  const source = converter.createBufferSource()
  source.buffer = converter.createBuffer(1, count, rate)
  const mono = source.buffer.getChannelData(0)
  let offset = 0
  for (const frame of frames) {
    mono.set(frame, offset)
    offset += frame.length
  }
  source.connect(converter.destination)
  source.start()
  const result = await converter.startRendering()
  return result.getChannelData(0).slice().buffer
}

type PendingTalk = { controller: AbortController; send?: () => void }
type Stage = 'idle' | 'opening' | 'recording' | 'sending'
export interface JuneTalk {
  label: string
  stage: Stage
  error?: string
  toggle: () => void
  cancel: () => void
  stopSpeaking?: () => void
}

/** One explicit utterance. No VAD startup or endpointing delay, and no microphone between turns. */
export function useJuneTalk(enabled: boolean, agent: AgentService, pcm16 = false): JuneTalk | undefined {
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  const [stage, setStage] = useState<Stage>('idle')
  const [error, setError] = useState<string>()
  const active = useRef<PendingTalk | null>(null)
  const blocked = useVoiceBlocked(true)
  const cancel = useCallback(() => {
    active.current?.controller.abort()
    active.current = null
    setStage('idle')
  }, [])
  const { messages } = agent.state
  // What the visitor types takes the place of what they were saying. A line of the avatar's own, on a walk or a
  // tour, does not, and is not spoken into the recording either.
  const lastAsked = messages.filter((id) => agent.services.conversation.actions.getMessagebyId(id)?.isUser).at(-1)
  const lastMessage = messages.at(-1)
  const { stopSpeaking } = agent.actions
  useEffect(() => {
    if (active.current?.send) stopSpeaking()
  }, [lastMessage, stopSpeaking])
  useEffect(() => {
    if (!enabled) return
    const hide = () => { if (document.hidden) cancel() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', cancel)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', cancel)
      cancel()
    }
  }, [cancel, enabled, lastAsked])
  useEffect(() => {
    if (blocked && stage !== 'opening') cancel()
  }, [blocked, stage, cancel])

  const toggle = async () => {
    if (active.current) {
      if (active.current.send) active.current.send()
      else cancel()
      return
    }
    if (!enabled || document.hidden) return
    const request: PendingTalk = { controller: new AbortController() }
    active.current = request
    const { signal } = request.controller
    setError(undefined)
    setStage('opening')
    try {
      const graph = getAudioGraph()
      if (!graph?.context.audioWorklet || !navigator.mediaDevices?.getUserMedia)
        throw new Error('Use HTTPS or localhost for microphone access')
      const { context } = graph
      await context.resume()
      if (signal.aborted || document.hidden) return
      if (consentApplies() && !(await askConsent(voiceDestination(true), 'audio', signal))) return
      if (signal.aborted) return
      await loadMicrophone(context)
      if (signal.aborted || document.hidden) return
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, autoGainControl: true, noiseSuppression: true }
      })
      const release = () => stream.getTracks().forEach((track) => track.stop())
      if (signal.aborted || document.hidden) return release()
      signal.addEventListener('abort', release, { once: true })
      stopSpeaking()
      const mic = context.createMediaStreamSource(stream)
      const input = new AudioWorkletNode(context, 'june-microphone')
      const frames: Float32Array[] = []
      input.port.onmessage = ({ data }) => frames.push(data)
      for (const track of stream.getTracks()) track.addEventListener('ended', cancel, { signal })
      mic.connect(input).connect(context.destination)
      // The capture finalizer owns the stream from here, including cancellation.
      signal.removeEventListener('abort', release)
      const done = await new Promise<boolean>((resolve) => {
        const finish = (send: boolean) => {
          clearTimeout(timer)
          request.send = undefined
          mic.disconnect()
          input.disconnect()
          input.port.close()
          release()
          resolve(send)
        }
        const timer = setTimeout(() => {
          setError('Recording discarded after 20 seconds. Try a shorter question.')
          finish(false)
        }, 20_000)
        request.send = () => finish(true)
        signal.addEventListener('abort', () => { if (request.send) finish(false) }, { once: true })
        setStage('recording')
      })
      if (!done || signal.aborted) return
      beginTurn()
      setStage('sending')
      const pcm = await voicePCM(frames, context.sampleRate)
      if (signal.aborted) return
      const result = await transcribeRemote(pcm, RATE, { signal, url: '/api/stt', pcm16 })
      if (signal.aborted) return
      if (!result.ok) throw new Error('Transcription failed. Check the connection.')
      if (!result.text) throw new Error('No speech heard. Please try again.')
      agent.actions.submitMessage(result.text, 'voice')
    } catch (reason) {
      if (!signal.aborted) setError(reason instanceof Error ? reason.message : 'Microphone unavailable')
    } finally {
      if (active.current === request) cancel()
    }
  }

  if (!enabled) return undefined
  const name = characterName(selectedModel)
  const label = { idle: name ? `Talk to ${name}` : 'Talk', opening: 'Cancel mic', recording: 'Send voice', sending: 'Cancel send' }[stage]
  return { stage, label, toggle, cancel, error, stopSpeaking }
}
