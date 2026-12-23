import { useCallback, useEffect, useMemo, useRef, useState } from 'react'


import { BoundaryTimeline } from '@ci-avatar/engine'

import { faceMode, FaceTrack } from '../face/neuralSpeech'
import { openTimedStream, playTimedStream, timedPcm, type TimedStream } from './timedStream'
import { getAudioGraph, hasAudioGraph, resumeAudioGraph } from './audioGraph'
import { mark as markLatency } from '../telemetry/latency'

import { isIOSShell } from '../../config/nativeShell'
import { inBay07 } from '../llm/config/bay07'
import { cleanText } from './textUtils'
import { deviceVoice } from './deviceVoice'
import { offerVoice, type SayNow } from './hearVoice'
import { recordingOf, type LineTimings } from './recordings'
import { atSpeed, timingsAt } from './tempo'
import { createSyntheticSpeechWav, syntheticSpeechDuration, syntheticWordTimings } from './syntheticSpeech'
import { type TTSConfig, type WhisperData, defaultTTSConfig, voiceFor } from './ttsConfig'
import { LOCAL_TTS_SILENCE_MS, type VitsCancel, type VitsReply, type VitsRequest } from './vitsMessages'
import { voiceRouteUrl } from '../../config/proxyRoute'
import { askToSend, ConsentDeclinedError, consentApplies, serverDestination } from '../consent/remoteConsent'

// Local TTS (vits-web) runs in a worker. Vite bundles vits.worker.ts with vits-web, and the browser loads it
// from the app's own origin.
const createTTSWorker = (): Worker => new Worker(new URL('./vits.worker.ts', import.meta.url), { type: 'module' })


/** In the apps a reply is sent to a server to be spoken only once the person has allowed it (remoteConsent.ts). */
async function allowSpeech(url: string, signal: AbortSignal): Promise<void> {
  if (await askToSend(url, 'speech', signal)) return
  throw new ConsentDeclinedError(serverDestination(url)?.name ?? url)
}

/** A redirect would pass the reply on to a host the person was not asked about. */
const noRedirects = (): RequestInit => (consentApplies() ? { redirect: 'error' } : {})

declare global {
  interface Window {
    /**
     * Optional host/console override for playback volume (0..1). Never set by the
     * app itself — read here so an embedder can duck TTS without a rebuild.
     */
    globalTTSVolume?: number
  }
}

interface TTSServiceOptions {
  config?: Partial<TTSConfig>
  onSpeechStart?: (text: string, whisperData: WhisperData) => void
  onSpeechEnd?: () => void
}

interface QueuedMessage {
  id: number
  text: string
  status: 'pending' | 'generating' | 'ready' | 'playing' | 'completed' | 'error'
  /** Aborted by a stop. It ends whatever is making this message's audio. */
  controller: AbortController
  /** Settles when the audio has been made, or could not be. Set once, so no message is asked for twice. */
  generation?: Promise<void>
  audio?: ArrayBuffer
  whisperData?: WhisperData
  stream?: TimedStream
  motion?: FaceTrack
  /** Word/viseme timings from a timing-capable upstream (Tier A), or from a recording. */
  timings?: LineTimings
  error?: string
  /** Told whether it was heard: when its sound begins, or when it is certain that there will be none. */
  heard?: (yes: boolean) => void
}

/**
 * Timings for the utterance currently playing, from whichever engine produced it.
 *
 * This is the single seam the three lip-sync tiers meet at:
 *  - Tier A (HeadTTS/Kokoro, and the recordings) fills `visemes`/`vtimes`/`vdurations` —
 *    exact phonetic shapes with millisecond timing.
 *  - Tier B/C fill only the word arrays; the letter-to-sound rules supply shapes
 *    and these supply the clock.
 *
 * `revision` increments whenever the data changes, so a consumer can rebuild its
 * schedule incrementally instead of diffing arrays every frame. Browser boundary
 * events arrive DURING playback, so this genuinely does change mid-utterance.
 */
export interface SpeechTimings {
  words: string[]
  wtimes: number[]
  wdurations: number[]
  visemes?: string[]
  vtimes?: number[]
  vdurations?: number[]
  revision: number
  motion?: FaceTrack
}

let globalId = 0

/**
 * Milliseconds between the last sound of a recorded sentence and the file of the next. The files have almost no
 * silence of their own, and nobody speaks without taking a breath.
 */
const BREATH = 300

/**
 * How much louder than its file a recording is played, because the voices of a device are 5 to 7 decibels louder than
 * the files. With more, the loudest moments would be cut off for a listener beside the avatar.
 */
const RECORDED = 1.4

/**
 * How long the device may take to begin a sentence with its own voice, ms. The first one loads the voice, and some
 * voices come over the network.
 */
const DEVICE_SILENCE = 8000

/**
 * How long the device is left alone after its voice was cut off, ms. Safari reports the end of that sentence a moment
 * late, and takes it for the end of the one that is being said by then.
 */
const CUT_OFF = 150

export const useTTSService = (options: TTSServiceOptions = {}) => {
  const { config: configPartial = {}, onSpeechStart, onSpeechEnd } = options
  const config = useMemo(() => ({ ...defaultTTSConfig, ...configPartial }), [configPartial])
  // The configured voice, or else the default of the engine in config.mode. A string, so the callbacks
  // that read it keep their identity across renders.
  const voice = voiceFor(config)
  const [revision, setRevision] = useState(0)
  const bumpRevision = useCallback(() => setRevision((value) => value + 1), [])
  const isProcessing = useRef(false)
  const messageQueue = useRef<QueuedMessage[]>([])
  // The ids are shared, so a service that starts after another has spoken does not start from 0.
  const nextExpectedId = useRef(globalId)
  const workerRef = useRef<Worker | null>(null)
  // The local (VITS) requests still waiting, by message id: the worker each one is in.
  const localRequestsRef = useRef(new Map<number, Worker>())
  // Barge-in support. `activeSourceRef`/`activeContextRef` track the audio that is
  // actually playing right now so stopSpeaking can cut it off mid-utterance (H4);
  // clearing the queue alone never interrupted the current sound. `generationRef`
  // is bumped on every stop so a stale queue loop that resumes after its audio is
  // cut can't clobber the freshly-reset cursor/queue and silently drop all future
  // speech (C1).
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null)
  const activeContextRef = useRef<AudioContext | null>(null)
  const analyserNodeRef = useRef<AnalyserNode | null>(null)
  const currentSpeechTextRef = useRef<string>('')
  const currentSpeechDurationRef = useRef<number>(0)
  const playbackStartTimeRef = useRef<number>(0)
  // When the breath after a recorded sentence is over, on the page's clock.
  const breathRef = useRef(0)
  const generationRef = useRef(0)
  // Real word timings for the utterance in flight. Populated from browser
  // `boundary` events (Tier C) or from a timing-capable upstream (Tier A).
  const boundaryTimelineRef = useRef(new BoundaryTimeline())
  // `speechSynthesis.getVoices()` returns [] until the engine has enumerated,
  // which on Chromium happens after a `voiceschanged` event — measured at 180
  // voices only after waiting. Reading it synchronously on the first utterance
  // therefore selected no voice at all and silently used the system default.
  const cachedVoicesRef = useRef<SpeechSynthesisVoice[]>([])
  const speechTimingsRef = useRef<SpeechTimings | null>(null)
  const timingRevisionRef = useRef(0)

  /**
   * Publish the timeline's current state. Called on every boundary, so the
   * consumer's schedule is rebuilt incrementally as words land rather than once
   * at the end — by which point the utterance is over.
   */
  const publishTimings = useCallback((timeline: BoundaryTimeline) => {
    const { words, wtimes, wdurations } = timeline.toWordTimings()
    speechTimingsRef.current = { words, wtimes, wdurations, revision: ++timingRevisionRef.current }
  }, [])
  // Once the Pocket TTS server proves unreachable (network-level failure), stop
  // hammering it for every message — degrade to silent text chat with one warning.
  const pocketUnreachable = useRef(false)
  // The same for a device that takes a sentence and never begins it, as one with no voice installed may. A tap
  // gives it another try, because a tap can be all that was missing.
  const deviceSilent = useRef(false)
  // When the device may be asked again after its voice was cut off, on the page's clock.
  const deviceFree = useRef(0)

  // Initialize worker for local TTS
  const getOrCreateWorker = useCallback(() => {
    if (!workerRef.current) {
      workerRef.current = createTTSWorker()
    }
    return workerRef.current
  }, [])

  // `generation` is the barge-in generation this audio belongs to (processQueue passes its own).
  // A stop can land while we await resume() or decodeAudioData(). Nothing is playing yet at that
  // point, so stopSpeaking has nothing to cut off; starting the stale buffer anyway would overlap
  // the next utterance and clobber the active-source refs (C1). Re-check after each await.
  // `started` is called when the sound begins, so that lips and gestures begin with it.
  const playAudioBuffer = useCallback(async (audioBuffer: ArrayBuffer, speechText?: string, generation = generationRef.current, started?: () => void): Promise<void> => {
    const graph = getAudioGraph()
    if (!graph) {
      started?.()
      return
    }

    const { context: audioContext, analyser } = graph
    // A context created before any user gesture starts suspended; resuming here
    // means the first reply after the user interacts is audible rather than
    // silently scheduled against a stopped clock.
    if (audioContext.state !== 'running') {
      await resumeAudioGraph()
      if (generationRef.current !== generation) return
    }

    // Bytes are in hand and decodable — everything after this is scheduling.
    markLatency('tts-first-byte')
    let decodedAudio = await audioContext.decodeAudioData(audioBuffer.slice(0))
    if (generationRef.current !== generation) return
    if (config.speed !== 1) {
      const { sampleRate } = decodedAudio
      const samples = atSpeed(decodedAudio.getChannelData(0), sampleRate, config.speed)
      decodedAudio = audioContext.createBuffer(1, samples.length, sampleRate)
      decodedAudio.getChannelData(0).set(samples)
    }
    const breath = breathRef.current - performance.now()
    if (breath > 0) {
      await new Promise((resolve) => setTimeout(resolve, breath))
      if (generationRef.current !== generation) return
    }

    return new Promise<void>((resolve) => {
      const source = audioContext.createBufferSource()
      const gainNode = audioContext.createGain()
      const volume = window.globalTTSVolume ?? config.volume
      // The device speaks for itself in this mode, so a sound in it is a recording.
      gainNode.gain.value = config.mode === 'browser' ? volume * RECORDED : volume

      source.buffer = decodedAudio
      source.connect(gainNode)
      // Route through the SHARED analyser so lip-sync sees every utterance
      // without a new node per chunk. It is already connected to the
      // destination; connecting it again per source would stack gain.
      if (analyser) gainNode.connect(analyser)
      else gainNode.connect(audioContext.destination)

      activeSourceRef.current = source
      activeContextRef.current = audioContext
      analyserNodeRef.current = analyser
      playbackStartTimeRef.current = audioContext.currentTime
      currentSpeechDurationRef.current = decodedAudio.duration
      if (speechText) currentSpeechTextRef.current = speechText
      bumpRevision()

      source.onended = () => {
        try {
          source.disconnect()
          gainNode.disconnect()
        } catch {
          // Already torn down by a barge-in.
        }
        if (activeSourceRef.current === source) {
          activeSourceRef.current = null
          // The shared analyser outlives the source, but nothing is feeding it
          // now — clear the ref so the render loop stops reading a silent node
          // and treating the mouth as still speaking.
          analyserNodeRef.current = null
        }
        resolve()
      }

      source.start(0)
      // The moment sound actually reaches the user.
      markLatency('first-audio')
      started?.()
    })
  }, [bumpRevision, config.mode, config.speed, config.volume])

  // Generate audio using browser speech synthesis
  const generateBrowserAudio = useCallback(async (_message: QueuedMessage) => {
    if (!('speechSynthesis' in window) || deviceSilent.current) {
      throw new Error('Speech synthesis not supported')
    }

    // For browser mode, we don't pre-generate audio, we play it directly during playback
    // Just mark as ready
    return Promise.resolve()
  }, [])

  // Deterministic, dependency-free audio for rendered animation tests. It uses
  // the same decoded-buffer/analyser path as remote and local TTS, unlike the
  // legacy harness shortcut that only queued synthetic viseme weights.
  //
  // It also reports its own word timings, like a timing-capable upstream does
  // (see `generateTimedAudio`), so a render test exercises the preferred lip-sync
  // tier and not only the acoustic fallback. At level zero the analyser still reads
  // silence, so no source takes the mouth and a silent harness page is unchanged.
  const generateSyntheticAudio = useCallback(
    async (message: QueuedMessage) => {
      const duration = syntheticSpeechDuration(message.text)
      message.audio = createSyntheticSpeechWav(message.text, { duration })
      message.timings = syntheticWordTimings(message.text, duration)
    },
    []
  )

  // Generate audio using local worker. Several sentences are in the worker at once (it speaks them one at a
  // time), so each one takes only the answer with its own id. Any message from the worker shows it is still
  // working; after LOCAL_TTS_SILENCE_MS with none, the sentence is given up so the queue can move on
  // (vitsMessages.ts says why that can happen). A stop cancels the sentence alone: the worker stays, so the
  // next one does not load the voice again.
  const generateLocalAudio = useCallback(
    async (message: QueuedMessage) => {
      return new Promise<void>((resolve, reject) => {
        const worker = getOrCreateWorker()
        let silence: ReturnType<typeof setTimeout> | undefined

        const stop = () => {
          clearTimeout(silence)
          localRequestsRef.current.delete(message.id)
          worker.removeEventListener('message', handleWorkerMessage)
          worker.removeEventListener('error', handleWorkerError)
          message.controller.signal.removeEventListener('abort', handleCancel)
          // A worker that failed takes no new sentences (fail, below); end it once its last one is done.
          const busy = [...localRequestsRef.current.values()].includes(worker)
          if (worker !== workerRef.current && !busy) worker.terminate()
        }

        const handleCancel = () => {
          const cancel: VitsCancel = { cancel: message.id }
          worker.postMessage(cancel)
          stop()
          reject(message.controller.signal.reason)
        }

        // A failure can leave the worker unable to speak again: onnxruntime keeps a failed start ("previous call
        // to 'initWasm()' failed", measured with its .wasm blocked), and a predict() that never ends stays in it.
        // So the next sentence starts a new worker, and this one finishes what else it has.
        const fail = (error: Error) => {
          if (workerRef.current === worker) workerRef.current = null
          stop()
          reject(error)
        }

        const waitForWorker = () => {
          clearTimeout(silence)
          silence = setTimeout(
            () => fail(new Error(`Local TTS: the worker sent nothing for ${LOCAL_TTS_SILENCE_MS / 1000} s`)),
            LOCAL_TTS_SILENCE_MS
          )
        }

        const handleWorkerMessage = (event: MessageEvent<VitsReply>) => {
          const reply = event.data
          if (reply.id !== message.id || 'progress' in reply) {
            // Another sentence's answer, or download progress: the worker is alive, so keep waiting.
            waitForWorker()
            return
          }
          if ('error' in reply) {
            fail(new Error(`Local TTS: ${reply.error}`))
            return
          }
          stop()
          message.audio = reply.audio
          resolve()
        }

        const handleWorkerError = (error: ErrorEvent) => fail(new Error(`Worker Error: ${error.message}`))

        worker.addEventListener('message', handleWorkerMessage)
        worker.addEventListener('error', handleWorkerError)
        message.controller.signal.addEventListener('abort', handleCancel)
        localRequestsRef.current.set(message.id, worker)
        waitForWorker()

        // A Piper voice id. The worker swaps one vits-web does not have for its default (vitsVoice.ts).
        const request: VitsRequest = { id: message.id, text: message.text, voice }
        worker.postMessage(request)
      })
    },
    [getOrCreateWorker, voice]
  )

  // Generate audio via the BFF (`remote` mode → POST /api/tts on the proxy in Settings).
  //
  // The BFF (apps/proxy) forwards this to a runtime-configured TTS upstream
  // (CosyVoice2 by default) and streams the audio back, so the browser needs no
  // API key or CORS and everything stays local to the appliance. We drain the
  // streamed body into an ArrayBuffer here and hand it to the existing queue /
  // playAudioBuffer path. This upstream carries no word timings, so lip-sync
  // falls to the acoustic tier (FFT energy + letter-to-sound shapes).
  const generateRemoteAudio = useCallback(
    async (message: QueuedMessage) => {
      // On the proxy Settings names, or this build's own (see voiceRouteUrl). `config.url` may
      // override the path for non-standard mounts.
      const url = voiceRouteUrl(config.url && config.url.startsWith('/') ? config.url : '/api/tts')

      // No voice unless one is configured (voiceFor), so the proxy's own APP_TTS_VOICE decides.
      const requestBody = {
        text: message.text,
        ...(voice ? { voice } : {}),
        format: 'mp3'
      }

      if (consentApplies()) await allowSpeech(url, message.controller.signal)
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: message.controller.signal,
        ...noRedirects()
      })

      if (!response.ok) {
        throw new Error(`Remote TTS API error: ${response.status} ${response.statusText}`)
      }

      // Consume the streamed audio. arrayBuffer() collects the full chunked
      // body; the stream still lets the first bytes leave the upstream early.
      message.audio = await response.arrayBuffer()
    },
    [config.url, voice]
  )

  /**
   * Tier A: BFF route that returns audio AND the engine's own word +
   * viseme timings (`POST /api/tts/timed`, backed by HeadTTS/Kokoro).
   *
   * This is the only path where the mouth is driven by what the synthesizer
   * actually produced rather than by something inferred after the fact. A 501
   * means the configured upstream cannot report timings; that is a normal
   * outcome, not an error, so we degrade to the plain streaming route and let
   * the acoustic tier take the mouth.
   */
  const generateTimedAudio = useCallback(
    async (message: QueuedMessage) => {
      // The address is read once, so the person is asked about the server the reply is sent to.
      const url = voiceRouteUrl('/api/tts/timed')
      const own = voice || config.kokoro
      const mode = faceMode(globalThis.location?.search ?? '', inBay07())
      const motion = (mode === 'neural' || mode === 'hybrid') &&
        (url === '/api/tts/timed' || url === globalThis.location?.origin + '/api/tts/timed')
      if (consentApplies()) await allowSpeech(url, message.controller.signal)
      const response = await fetch(url, {
        method: 'POST',
        // Another speed needs the whole of the sound, which only the JSON answer has.
        headers: {
          'Content-Type': 'application/json',
          Accept: (config.speed === 1 ? timedPcm + (motion ? ';face=arkit52-v1' : '') + ', ' : '') + 'application/json'
        },
        // Only a voice that was chosen, or the character's own, so that otherwise the proxy's APP_TTS_VOICE decides.
        body: JSON.stringify({ text: message.text, ...(own ? { voice: own } : {}), format: 'wav' }),
        signal: message.controller.signal,
        ...noRedirects()
      })

      if (response.status === 501) {
        throw new Error('TIMED_TTS_UNSUPPORTED')
      }
      if (!response.ok) {
        throw new Error(`Timed TTS API error: ${response.status} ${response.statusText}`)
      }

      if (response.body && response.headers?.get?.('content-type')?.split(';')[0].trim() === timedPcm) {
        message.stream = await openTimedStream(response.body, message.controller.signal)
        message.timings = message.stream.timings
        if (mode) {
          const { timings, frames, rate } = message.stream
          message.motion = new FaceTrack(mode)
          if (motion && typeof timings.faceId === 'string') {
            void message.motion.load(timings.faceId, frames / rate, message.controller.signal)
          }
        }
        markLatency('tts-first-byte')
        return
      }

      const payload = (await response.json()) as {
        audio?: string
        timings?: LineTimings
      }
      if (!payload.audio) throw new Error('Timed TTS returned no audio')

      const binary = atob(payload.audio)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
      message.audio = bytes.buffer
      message.timings = payload.timings
    },
    [config.kokoro, config.speed, voice]
  )

  // Generate audio using Pocket TTS server
  const generatePocketAudio = useCallback(
    async (message: QueuedMessage) => {
      const serverUrl = config.pocketTts?.serverUrl || 'http://localhost:8000'
      const voice = config.pocketTts?.voice || 'marius'

      const formData = new FormData()
      formData.append('text', message.text)
      
      // Check if voice is a URL (http://, https://, or hf://) or a predefined voice name
      if (voice.startsWith('http://') || voice.startsWith('https://') || voice.startsWith('hf://')) {
        formData.append('voice_url', voice)
      } else {
        // Use predefined voice name as voice_url
        formData.append('voice_url', voice)
      }

      if (pocketUnreachable.current) {
        throw new Error('POCKET_TTS_UNREACHABLE')
      }

      if (consentApplies()) await allowSpeech(`${serverUrl}/tts`, message.controller.signal)

      let response: Response
      try {
        response = await fetch(`${serverUrl}/tts`, {
          method: 'POST',
          body: formData,
          signal: message.controller.signal,
          ...noRedirects()
        })
      } catch (error) {
        // A stop aborted the request, which says nothing about the server.
        if (message.controller.signal.aborted) throw error
        // Network-level failure (server not running / wrong host). Remember it so
        // the rest of the session degrades quietly instead of erroring per message.
        pocketUnreachable.current = true
        console.warn(
          `TTS: Pocket TTS server unreachable at ${serverUrl}; speech is disabled. ` +
            'Run a Pocket TTS server there, set VITE_POCKET_TTS_URL, or set VITE_TTS_MODE=browser.'
        )
        throw new Error('POCKET_TTS_UNREACHABLE')
      }

      if (!response.ok) {
        throw new Error(`Pocket TTS API error: ${response.status} ${response.statusText}`)
      }

      message.audio = await response.arrayBuffer()
    },
    [config.pocketTts?.serverUrl, config.pocketTts?.voice]
  )

  // Generate audio for a specific message
  const generateAudioForMessage = useCallback(
    async (message: QueuedMessage) => {
      message.status = 'generating'
      console.log(`Generating audio for message ${message.id}`)

      try {
        if (config.mode === 'remote') {
          await generateRemoteAudio(message)
        } else if (config.mode === 'browser') {
          const recording = recordingOf(config.recordings, message.text)
          if (recording) {
            try {
              // Capacitor iOS serves ordinary MP3s as URLResponse. WebKit
              // reports status 0 and no MIME header, dropping the packaged voice.
              // An open range returns the whole file as HTTP 206 with its MIME type.
              const res = await fetch(recording.url, {
                signal: message.controller.signal,
                ...(isIOSShell() ? { headers: { Range: 'bytes=0-' } } : {})
              })
              if (res.ok && res.headers.get('Content-Type')?.startsWith('audio/')) {
                message.audio = await res.arrayBuffer()
                message.timings = recording.timings
              }
            } catch (error) {
              if (message.controller.signal.aborted) throw error
            }
          }
          if (!message.audio?.byteLength) await generateBrowserAudio(message)
        } else if (config.mode === 'local') {
          await generateLocalAudio(message)
        } else if (config.mode === 'pocket') {
          await generatePocketAudio(message)
        } else if (config.mode === 'synthetic') {
          await generateSyntheticAudio(message)
        } else if (config.mode === 'headtts') {
          try {
            await generateTimedAudio(message)
          } catch (err) {
            // An upstream with no timing support is a configuration fact, not a
            // failure: fall through to plain streamed audio and let the acoustic
            // tier drive the mouth.
            if ((err as Error).message !== 'TIMED_TTS_UNSUPPORTED') throw err
            console.info('TTS: upstream reports no timings; using the acoustic lip-sync tier.')
            await generateRemoteAudio(message)
          }
        }
        message.status = 'ready'
      } catch (error) {
        const errMessage = error instanceof Error ? error.message : 'Unknown error'
        // The unreachable-server case is already warned about once; don't spam
        // the console for every queued message. A request a stop aborted is not
        // an error either.
        if (
          errMessage !== 'POCKET_TTS_UNREACHABLE' &&
          !(error instanceof ConsentDeclinedError) &&
          !message.controller.signal.aborted
        ) {
          console.error(`Error generating audio for message ${message.id}:`, error)
        }
        message.status = 'error'
        message.error = errMessage
      }
    },
    [config.recordings, config.mode, generateRemoteAudio, generateBrowserAudio, generateLocalAudio, generatePocketAudio, generateSyntheticAudio, generateTimedAudio]
  )

  const startGeneration = useCallback(
    (message: QueuedMessage) => (message.generation ??= generateAudioForMessage(message)),
    [generateAudioForMessage]
  )

  // The proxy's modes make one breath ahead: while one plays, the audio of the next is asked for. So the gap
  // between two breaths is not the time it takes to synthesize the second. A recording is fetched ahead too.
  const generateAhead = useCallback(() => {
    if (config.mode !== 'remote' && config.mode !== 'headtts' && !config.recordings) return
    const [playing, next] = messageQueue.current
    if (playing?.status === 'playing' && next) void startGeneration(next)
  }, [config.mode, config.recordings, startGeneration])

  // Process the queue sequentially
  const processQueue = useCallback(async () => {
    if (isProcessing.current) return
    isProcessing.current = true

    // Snapshot the barge-in generation this loop belongs to. If a stop happens
    // while we're awaiting generation/playback below, `generationRef` moves on and
    // every guard makes this stale loop bail without mutating the (now newer) queue
    // state — the root of the "all future speech silently dropped" bug (C1).
    const myGeneration = generationRef.current

    try {
      while (true) {
        if (generationRef.current !== myGeneration) break

        const nextMessage = messageQueue.current.find((msg) => msg.id === nextExpectedId.current)

        if (!nextMessage) {
          // No more messages to process
          break
        }

        // Make its audio, or wait for the audio that is already being made
        if (nextMessage.status === 'pending' || nextMessage.status === 'generating') {
          await startGeneration(nextMessage)
          // A barge-in during (possibly slow) generation invalidates this loop.
          if (generationRef.current !== myGeneration) break
        }

        // If message is not ready after generation, skip for now
        if (nextMessage.status !== 'ready') {
          if (nextMessage.status === 'error') {
            if (nextMessage.error !== 'POCKET_TTS_UNREACHABLE') {
              console.warn(`Skipping message ${nextMessage.id} due to error:`, nextMessage.error)
            }
            nextMessage.heard?.(false)
            messageQueue.current = messageQueue.current.filter((msg) => msg.id !== nextMessage.id)
            nextExpectedId.current = nextMessage.id + 1
            continue
          }
          // For other cases, exit and let it be handled later
          break
        }

        // Play the message
        nextMessage.status = 'playing'
        console.log(`Playing message ${nextMessage.id}`)
        generateAhead()

        const timings = nextMessage.timings && timingsAt(nextMessage.timings, config.speed)
        const announce = () => {
          nextMessage.heard?.(true)
          speechTimingsRef.current = timings
            ? { ...timings, motion: nextMessage.motion, revision: ++timingRevisionRef.current }
            : null
          onSpeechStart?.(nextMessage.text, timings ?? { words: [], wtimes: [], wdurations: [] })
        }

        try {
          // Do not animate queued breaths while their first audio block is still in flight.
          const stream = nextMessage.stream
          if (stream) {
            const graph = getAudioGraph()
            if (!graph) {
              stream.close()
              throw new Error('Audio graph unavailable')
            }
            try {
              await playTimedStream(
                stream,
                graph,
                window.globalTTSVolume ?? config.volume,
                (at) => {
                  activeContextRef.current = graph.context
                  analyserNodeRef.current = graph.analyser
                  playbackStartTimeRef.current = at
                  currentSpeechDurationRef.current = stream.frames / stream.rate
                  currentSpeechTextRef.current = nextMessage.text
                  markLatency('first-audio')
                  announce()
                  bumpRevision()
                },
                (seconds) => { playbackStartTimeRef.current += seconds }
              )
            } finally {
              if (generationRef.current === myGeneration) {
                analyserNodeRef.current = null
                speechTimingsRef.current = null
                currentSpeechTextRef.current = ''
                bumpRevision()
              }
            }
          } else if (config.mode === 'browser' && !nextMessage.audio?.byteLength) {
            const wait = deviceFree.current - performance.now()
            if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
            if (generationRef.current !== myGeneration) return
            await new Promise<void>((resolve, reject) => {
              const utterance = new SpeechSynthesisUtterance(nextMessage.text)
              utterance.rate = config.speed
              utterance.pitch = config.pitch
              // Use global volume if available, otherwise fall back to config volume
              utterance.volume = window.globalTTSVolume ?? config.volume

              const voices = cachedVoicesRef.current.length > 0 ? cachedVoicesRef.current : speechSynthesis.getVoices()
              const own = deviceVoice(voices, voice, config.accent)
              if (own) {
                utterance.voice = own
                console.log('TTS: Using device voice:', own.name, own.lang)
              }
              // Android goes by the language and not by the voice.
              const language = own?.lang ?? config.accent
              if (language) utterance.lang = language

              // Tier C lip-sync. `speechSynthesis` exposes no audio graph, so
              // there is no FFT to read — but it does report when each word
              // begins. That is real timing from the engine actually making the
              // sound, and it is what makes the DEFAULT install lip-sync at all.
              const timeline = boundaryTimelineRef.current
              timeline.reset(nextMessage.text)

              const limit = setTimeout(() => {
                if (generationRef.current !== myGeneration) return
                deviceSilent.current = true
                speechSynthesis.cancel()
                reject(new Error('Browser TTS Error: the device did not begin to speak'))
              }, DEVICE_SILENCE)
              // Lips and gestures begin with the sound, as they do for every other engine.
              const asked = performance.now() / 1000
              let begun = false
              const begin = () => {
                clearTimeout(limit)
                if (begun || generationRef.current !== myGeneration) return
                begun = true
                announce()
                publishTimings(timeline)
                currentSpeechTextRef.current = nextMessage.text
                currentSpeechDurationRef.current = nextMessage.text.length * 0.065
                // Browsers count `elapsedTime` from the request and not from the first sound.
                playbackStartTimeRef.current = asked
              }
              utterance.onstart = begin

              // `elapsedTime` units differ between engines; BoundaryTimeline
              // infers the unit for the utterance rather than guessing per event.
              // A cancelled utterance can still report late. Its words are no longer being spoken.
              utterance.onboundary = (event: SpeechSynthesisEvent) => {
                begin()
                if (generationRef.current !== myGeneration) return
                timeline.addBoundary(
                  event.charIndex ?? 0,
                  event.elapsedTime ?? 0,
                  (event as SpeechSynthesisEvent & { charLength?: number }).charLength
                )
                publishTimings(timeline)
              }

              utterance.onend = (event) => {
                clearTimeout(limit)
                if (generationRef.current === myGeneration) {
                  timeline.finish(event.elapsedTime ?? 0)
                  publishTimings(timeline)
                }
                resolve()
              }
              utterance.onerror = (event) => {
                clearTimeout(limit)
                reject(new Error(`Browser TTS Error: ${event.error}`))
              }

              speechSynthesis.speak(utterance)
            })
          } else if (nextMessage.audio && nextMessage.audio.byteLength > 0) {
            await playAudioBuffer(nextMessage.audio, nextMessage.text, myGeneration, announce)
            // The last shape of a recording is the rest after its last sound, which is a part of the breath.
            const quiet = config.mode === 'browser' && timings?.vdurations?.at(-1)
            if (quiet && generationRef.current === myGeneration)
              breathRef.current = performance.now() + BREATH / config.speed - quiet
          }
        } catch (playbackError) {
          // A stop makes the browser's voice report an error for the utterance it cancels.
          if (generationRef.current === myGeneration) {
            console.error(`Error playing message ${nextMessage.id}:`, playbackError)
          }
        }

        // If a barge-in cut in during playback (stopSpeaking stops the active
        // source, which resolves the await above), abandon this loop WITHOUT
        // advancing the cursor or mutating the queue — the newer generation owns
        // that state now. Advancing here is exactly what desynced `nextExpectedId`
        // from newly-enqueued ids and silently dropped all later speech (C1).
        if (generationRef.current !== myGeneration) break

        // Mark as completed and remove from queue
        nextMessage.heard?.(false)
        nextMessage.status = 'completed'
        messageQueue.current = messageQueue.current.filter((msg) => msg.id !== nextMessage.id)
        nextExpectedId.current = nextMessage.id + 1
      }

      // Call onSpeechEnd only when queue is empty (and this loop is still current).
      if (generationRef.current === myGeneration && onSpeechEnd && messageQueue.current.length === 0) {
        currentSpeechTextRef.current = ''
        bumpRevision()
        onSpeechEnd()
      }
    } catch (error) {
      console.error('Queue processing error:', error)
      if (generationRef.current === myGeneration && onSpeechEnd) {
        currentSpeechTextRef.current = ''
        bumpRevision()
        onSpeechEnd()
      }
    } finally {
      // Only the current generation owns the processing flag; a stale loop must not
      // clear it out from under the loop a post-barge-in speak() just started.
      if (generationRef.current === myGeneration) {
        isProcessing.current = false
      }
    }
  }, [
    startGeneration,
    generateAhead,
    publishTimings,
    config.speed,
    config.pitch,
    config.volume,
    config.mode,
    config.accent,
    voice,
    onSpeechStart,
    playAudioBuffer,
    onSpeechEnd,
    bumpRevision
  ])

  // Add message to queue and assign ID
  const speak = useCallback(
    async (text: string, heard?: (yes: boolean) => void) => {
      if (!text.trim()) return null

      // Clean first, and take an id only for a message that will really be queued.
      // processQueue looks for exactly `nextExpectedId`, so an id handed out and then
      // dropped (`---` or `**` cleans to nothing) would strand every message after it
      // until the next stopSpeaking() resynced the cursor.
      const cleanedText = cleanText(text)
      if (!cleanedText.trim()) return null

      const messageId = globalId++

      const queuedMessage: QueuedMessage = {
        id: messageId,
        text: cleanedText,
        status: 'pending',
        controller: new AbortController(),
        heard
      }

      messageQueue.current.push(queuedMessage)
      console.log(`Queued message ${messageId}:`, cleanedText.substring(0, 50))

      // For local and pocket modes, send every pending message now, so the next one is being made while one plays.
      // Pocket's server gets them all at once; the local worker queues them and speaks one at a time.
      if (config.mode === 'local' || config.mode === 'pocket') {
        const allPendingMessages = messageQueue.current.filter((msg) => msg.status === 'pending')
        allPendingMessages.forEach((message) => {
          void startGeneration(message) // Don't await
        })
      }
      // This message may be the one after the one now playing.
      generateAhead()

      // Start processing if not already running
      if (!isProcessing.current) {
        processQueue()
      }
      bumpRevision()

      return messageId
    },
    [processQueue, config.mode, startGeneration, generateAhead, bumpRevision]
  )

  const stopSpeaking = useCallback(() => {
    const wasSpeaking = isProcessing.current || messageQueue.current.length > 0 || activeSourceRef.current !== null

    // Invalidate any in-flight queue loop first: its post-await bookkeeping must not
    // run against the queue state we're about to reset (C1).
    generationRef.current++

    if ('speechSynthesis' in window) {
      if (speechSynthesis.speaking) deviceFree.current = performance.now() + CUT_OFF
      speechSynthesis.cancel()
    }

    // Actually stop the audio playing right now (pocket/local/remote modes).
    // Clear the ref BEFORE stop() so the source's onended (whether it fires
    // synchronously or later) sees it's no longer active and only resolves its
    // promise — letting the stale queue loop resume and bail cleanly (H4/C1).
    const active = activeSourceRef.current
    activeSourceRef.current = null
    activeContextRef.current = null
    analyserNodeRef.current = null
    currentSpeechTextRef.current = ''
    currentSpeechDurationRef.current = 0
    playbackStartTimeRef.current = 0
    breathRef.current = 0
    // Drop the schedule too: a stale one would keep shaping the mouth through
    // the words the user just interrupted.
    speechTimingsRef.current = null
    if (active) {
      try {
        active.stop()
      } catch {
        // Not started yet / already stopped — safe to ignore.
      }
      try {
        active.disconnect()
      } catch {
        // ignore
      }
    }

    // Abort the requests still making audio: fetches end, and the local worker drops the sentences. The worker
    // itself stays, with the voice it has loaded.
    for (const message of messageQueue.current) {
      message.controller.abort()
      // It was cut off, which says nothing about the voice.
      message.heard?.(true)
    }

    // Clear the queue and resync the expected-id cursor to the next id that will be
    // assigned, so a fresh speak() right after a barge-in still matches and plays (C1).
    messageQueue.current = []
    nextExpectedId.current = globalId
    isProcessing.current = false

    // Call speech end callback when speech is stopped
    if (wasSpeaking && onSpeechEnd) {
      onSpeechEnd()
    }
    bumpRevision()
  }, [bumpRevision, onSpeechEnd])

  const sayNow = useCallback<SayNow>(
    (text) => {
      stopSpeaking()
      return new Promise((resolve) => void speak(text, resolve))
    },
    [speak, stopSpeaking]
  )
  useEffect(() => offerVoice(sayNow), [sayNow])

  // Safari lets sound out only during a tap, and an avatar often speaks a moment after one: when it has walked
  // somewhere, or when a model has answered. So every tap opens the way for what may follow it.
  const plays = config.mode !== 'browser' || Boolean(config.recordings)
  const onDevice = config.mode === 'browser'
  const primed = useRef(false)
  useEffect(() => {
    const open = () => {
      if (plays || hasAudioGraph()) void resumeAudioGraph()
      if (!onDevice || !('speechSynthesis' in window)) return
      deviceSilent.current = false
      // The device's own voice wants a sentence for this. An empty one will do, and only the first time.
      if (!primed.current) speechSynthesis.speak(new SpeechSynthesisUtterance(''))
      primed.current = true
    }
    window.addEventListener('click', open, true)
    return () => window.removeEventListener('click', open, true)
  }, [plays, onDevice])

  // Keep the voice list warm so the first utterance can honour the voice.
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const refresh = () => {
      const voices = speechSynthesis.getVoices()
      if (voices.length > 0) cachedVoicesRef.current = voices
    }
    refresh()
    speechSynthesis.addEventListener?.('voiceschanged', refresh)
    return () => speechSynthesis.removeEventListener?.('voiceschanged', refresh)
  }, [])

  // Cleanup requests and worker on unmount
  useEffect(() => {
    const generation = generationRef
    return () => {
      generation.current++
      for (const message of messageQueue.current) message.controller.abort()
      workerRef.current?.terminate()
      workerRef.current = null
    }
  }, [])

  const getQueueStatus = useCallback(() => {
    return {
      queueLength: messageQueue.current.length,
      isProcessing: isProcessing.current,
      nextExpectedId: nextExpectedId.current,
      messages: messageQueue.current.map((msg) => ({
        id: msg.id,
        status: msg.status,
        text: msg.text.substring(0, 50) + (msg.text.length > 50 ? '...' : '')
      }))
    }
  }, [])

  const getAnalyser = useCallback((): AnalyserNode | undefined => {
    return analyserNodeRef.current ?? undefined
  }, [])

  /**
   * Timings for the utterance currently playing, or null when nothing is.
   * See SpeechTimings — this is where all three lip-sync tiers meet.
   */
  const getSpeechTimings = useCallback((): SpeechTimings | null => {
    return speechTimingsRef.current
  }, [])

  const getCurrentSpeechInfo = useCallback(() => {
    return {
      text: currentSpeechTextRef.current,
      duration: currentSpeechDurationRef.current,
      startTime: playbackStartTimeRef.current,
      audioContext: activeContextRef.current
    }
  }, [])

  const state = useMemo(() => ({
    isSpeaking: isProcessing.current,
    audioQueue: messageQueue.current.length
  }), [revision])

  const actions = useMemo(
    () => ({
      speak,
      stopSpeaking,
      playAudioBuffer,
      getQueueStatus,
      getAnalyser,
      getCurrentSpeechInfo,
      getSpeechTimings
    }),
    [speak, stopSpeaking, playAudioBuffer, getQueueStatus, getAnalyser, getCurrentSpeechInfo, getSpeechTimings]
  )

  return useMemo(
    () => ({
      state,
      actions
    }),
    [state, actions]
  )
}
