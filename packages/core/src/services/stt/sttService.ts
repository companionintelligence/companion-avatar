import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { defaultSTTConfig, type STTConfig } from './sttConfig'
import { useVoiceBlocked } from '../consent/remoteConsent'
import type { MicrophoneProblem } from '../vad/microphoneProblem'


interface STTPerformResult {
  text: string
  interrupt: number
  confidence: number
  spoken: boolean
  human: boolean
  comment: string
  rcounter: number
  bcounter: number
  final: boolean
  bargein: boolean
}

interface UseSTTServiceProps {
  config?: Partial<STTConfig>
  onPerform?: (result: STTPerformResult) => void
  onInterimTranscript?: (text: string) => void
  /** Speech will not be transcribed, because the recognizer was refused, has no microphone or cannot be reached. */
  onDenied?: (problem: MicrophoneProblem) => void
}

/** How often in a row the recognizer may fail to reach its service before the visitor is told. */
const patience = 3

interface SpeechRecognitionAlternative {
  transcript: string
  confidence: number
}

interface SpeechRecognitionResult {
  [index: number]: SpeechRecognitionAlternative
  isFinal: boolean
  length: number
}

interface SpeechRecognitionResultList {
  [index: number]: SpeechRecognitionResult
  length: number
}

interface SpeechRecognitionEventType {
  resultIndex: number
  results: SpeechRecognitionResultList
}

interface BaseSpeechRecognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  /** Stops without returning a result for what has been heard. */
  abort(): void
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event: Event) => void) | null
  onresult: ((event: SpeechRecognitionEventType) => void) | null
}

interface ExtendedSpeechRecognition extends BaseSpeechRecognition {
  start2: () => void
  stop2: () => void
  kick: (event?: Event) => void
}

interface WindowWithSpeech extends Window {
  SpeechRecognition?: { new (): BaseSpeechRecognition }
  webkitSpeechRecognition?: { new (): BaseSpeechRecognition }
}

export interface RecognitionResult {
  text: string
  final: boolean
  confidence: number
}

/**
 * Collect every recognition result from `event.resultIndex` onward as trimmed
 * {text, final, confidence}. Pulled out of the onresult handler as a pure function so the
 * continuous-recognition contract — process ALL new results in each event, not just the first —
 * is unit-testable without a DOM or a live SpeechRecognition. (A prior `i < 1` loop bound
 * processed only index 0, silently dropping every finalized segment after the first in a
 * continuous session.)
 */
export function collectRecognitionResults(event: SpeechRecognitionEventType): RecognitionResult[] {
  const out: RecognitionResult[] = []
  for (let i = event.resultIndex; i < event.results.length; ++i) {
    const data = event.results[i]
    out.push({ text: data[0].transcript.trim(), final: data.isFinal, confidence: data[0].confidence || 1 })
  }
  return out
}

/**
 * Speech input through the browser's SpeechRecognition. On Chromium it sends the microphone audio to the
 * browser vendor's servers. With `config.remote` the app transcribes through its own server instead
 * (remoteStt.ts), and this service never makes or starts a recognizer.
 *
 * In the apps the recognizer's audio can reach whoever runs it, so it is not started until the person
 * has allowed that (remoteConsent.ts). On iOS the system asks that itself, with its own alert.
 */
export const useSTTService = ({
  config: configPartial = {},
  onPerform,
  onInterimTranscript,
  onDenied
}: UseSTTServiceProps = {}) => {
  const config = { ...defaultSTTConfig, ...configPartial }
  const [isListening, setIsListening] = useState(false)
  const [allowed, setAllowed] = useState(true)
  const [desired, setDesired] = useState(false)
  // True while the person has not allowed the recognizer to hear them.
  const blocked = useVoiceBlocked(false)

  const recognitionRef = useRef<ExtendedSpeechRecognition | null>(null)
  const rcounterRef = useRef(1)
  const bcounterRef = useRef(1)
  const activeRef = useRef(false)
  /** Set by discard(): results are ignored until a new session has started. */
  const droppedRef = useRef(false)
  const retryRef = useRef({ count: 0, timerId: 0 as number | undefined })

  // The recognizer is made once and its handlers live as long as it does, while the caller passes new
  // callbacks on every render, closing over that render's settings and conversation. What the handlers call
  // and read is kept here, committed after each render, so a result always goes to the current ones.
  const latestRef = useRef({ allowed, desired, blocked, remote: config.remote, onPerform, onInterimTranscript, onDenied })
  useLayoutEffect(() => {
    latestRef.current = { allowed, desired, blocked, remote: config.remote, onPerform, onInterimTranscript, onDenied }
  })

  /** Whether the recognizer should be running now. */
  const wanted = useCallback(() => {
    const { allowed, desired, blocked, remote } = latestRef.current
    return allowed && desired && !blocked && !remote
  }, [])

  const clearRetry = useCallback(() => {
    if (retryRef.current.timerId) {
      clearTimeout(retryRef.current.timerId)
      retryRef.current.timerId = undefined
    }
  }, [])

  const initRecognition = useCallback(() => {
    if (recognitionRef.current || latestRef.current.remote) return

    const windowWithSpeech = window as WindowWithSpeech

    if (!windowWithSpeech.webkitSpeechRecognition && !windowWithSpeech.SpeechRecognition) {
      console.error('STT: Speech recognition not supported in this browser')
      return
    }

    const SpeechRecognitionClass = windowWithSpeech.SpeechRecognition || windowWithSpeech.webkitSpeechRecognition
    if (!SpeechRecognitionClass) {
      console.error('STT: Speech recognition constructor not found')
      return
    }

    const recognition = new SpeechRecognitionClass() as ExtendedSpeechRecognition

    recognition.lang = config.language
    recognition.continuous = config.continuous
    recognition.interimResults = true

    const start2 = () => {
      if (activeRef.current) return
      try {
        recognition.start()
        // start() throws until the last session has ended, so nothing that session heard can still arrive.
        droppedRef.current = false
      } catch {
        console.error('STT: recognizer started but with error')
      }
      activeRef.current = true
    }

    const stop2 = () => {
      if (!activeRef.current) return
      try {
        recognition.stop()
      } catch {
        console.error('STT: recognizer stopped but with error')
      }
      activeRef.current = false
    }

    const kick = (event?: Event) => {
      const anyEvent = event as unknown as { error?: string; message?: string }
      const errorType = anyEvent?.error

      if (event) {
        console.error('STT: speech recognition error, restarting', { error: errorType, event })
      }

      // Stop current session safely
      try {
        recognition.stop()
      } catch {
        // ignore stop errors
      }

      // Decide backoff based on error type
      let delayMs = 200
      let shouldRestart = wanted()

      switch (errorType) {
        case 'not-allowed':
        case 'service-not-allowed':
          // Permission denied or service not allowed – do not loop
          setAllowed(false)
          activeRef.current = false
          shouldRestart = false
          latestRef.current.onDenied?.('speech-denied')
          break
        case 'audio-capture':
          // No microphone available
          setAllowed(false)
          activeRef.current = false
          shouldRestart = false
          latestRef.current.onDenied?.('missing')
          break
        case 'network':
          // Exponential backoff for transient network failures
          retryRef.current.count++
          delayMs = 200 * Math.pow(2, retryRef.current.count)
          // A browser may have a recognizer and no service behind it. "Listening" must not stand there for ever.
          if (retryRef.current.count >= patience || !navigator.onLine) {
            retryRef.current.count = 0
            setAllowed(false)
            activeRef.current = false
            shouldRestart = false
            latestRef.current.onDenied?.('speech-down')
          }
          break
        case 'no-speech':
        case 'aborted':
        default:
          // Quick restart for benign/transient issues
          retryRef.current.count = 0
          delayMs = 200
          break
      }

      // Clear any pending restart
      clearRetry()

      if (!shouldRestart) return

      // Schedule restart guarded by desired/allowed flags
      retryRef.current.timerId = window.setTimeout(() => {
        if (wanted()) {
          recognition.start2?.()
        }
      }, delayMs)
    }

    recognition.onerror = kick

    recognition.onstart = () => {
      setIsListening(true)
      activeRef.current = true
    }

    recognition.onend = () => {
      setIsListening(false)
      activeRef.current = false
    }

    recognition.onresult = (event: SpeechRecognitionEventType) => {
      // Dropped: a result after discard(), or still on its way when the app moved to remote transcription
      // or the person withdrew their consent.
      if (droppedRef.current || latestRef.current.remote || latestRef.current.blocked) return
      // It has started before it finds out that it cannot reach its service. Only a result shows that it can.
      retryRef.current.count = 0
      for (const { text, final, confidence } of collectRecognitionResults(event)) {
        const comment = `User vocalization ${bcounterRef.current} final ${final}`

        const performResult: STTPerformResult = {
          text,
          interrupt: performance.now(),
          confidence,
          spoken: true,
          human: true,
          comment,
          rcounter: rcounterRef.current,
          bcounter: bcounterRef.current,
          final,
          bargein: true
        }

        latestRef.current.onPerform?.(performResult)

        if (!final) {
          latestRef.current.onInterimTranscript?.(text)
          bcounterRef.current++
        } else {
          latestRef.current.onInterimTranscript?.('')
          rcounterRef.current++
          bcounterRef.current = 1
          kick()
        }
      }
    }

    recognition.start2 = start2
    recognition.stop2 = stop2
    recognition.kick = kick

    recognitionRef.current = recognition
  }, [wanted, clearRetry, config.continuous, config.language])

  const updateListening = useCallback(() => {
    if (!recognitionRef.current) return

    if (allowed && desired && !blocked && !config.remote) {
      recognitionRef.current.start2()
    } else {
      recognitionRef.current.stop2()
    }
  }, [allowed, desired, blocked, config.remote])

  /**
   * Drops whatever the recognizer has heard and not yet reported, so it never becomes a turn. Chromium ignores
   * abort() after stop() and still returns a result, so results are also ignored until a new session starts.
   */
  const discard = useCallback(() => {
    droppedRef.current = true
    const recognition = recognitionRef.current
    if (!recognition) return
    clearRetry()
    try {
      recognition.abort()
    } catch {
      // It was not running.
    }
    activeRef.current = false
  }, [clearRetry])

  const setAllowedState = useCallback((state: boolean) => {
    setAllowed(state)
  }, [])

  const setDesiredState = useCallback(
    (state: boolean) => {
      setDesired(state)
      if (state) {
        initRecognition()
      }
    },
    [initRecognition]
  )

  useEffect(() => {
    updateListening()
  }, [updateListening])

  // Moving to remote transcription ends the browser's recognizer, if one was already running, and so
  // does withdrawing consent for it.
  useEffect(() => {
    if (config.remote || blocked) discard()
  }, [config.remote, blocked, discard])

  useEffect(() => {
    return () => {
      clearRetry()
      if (recognitionRef.current) {
        recognitionRef.current.stop2?.()
      }
    }
  }, [clearRetry])


  const state = useMemo(() => ({
    isListening,
    allowed,
    desired
  }), [isListening, allowed, desired])

  const actions = useMemo(
    () => ({
      setAllowed: setAllowedState,
      setDesired: setDesiredState,
      startListening: () => setDesiredState(true),
      stopListening: () => setDesiredState(false),
      discard
    }),
    [setAllowedState, setDesiredState, discard]
  )

  return useMemo(
    () => ({
      state,
      actions
    }),
    [state, actions]
  )
}
