import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {  defaultVadConfig, type VADConfig, type VADResult } from './vadConfig'

// Type for VAD instance
interface VADInstance {
  start: () => void | Promise<void>
  pause: () => void | Promise<void>
  destroy?: () => void
}

interface VADProbs {
  isSpeech: number
}

interface UseVADServiceProps {
  config?: Partial<VADConfig>
  onVADResult?: (result: VADResult) => void
  onSpeechStart?: () => void
  onSpeechEnd?: (audio: ArrayBuffer) => void
}

export const useVADService = ({
  config: configPartial = {},
  onVADResult,
  onSpeechStart,
  onSpeechEnd
}: UseVADServiceProps = {}) => {
  const config = useMemo(() => ({ ...defaultVadConfig, ...configPartial }), [configPartial])

  const [isListening, setIsListening] = useState(false)
  const [isDetecting, setIsDetecting] = useState(false)
  const vadRef = useRef<VADInstance | null>(null)
  const initRef = useRef<Promise<void> | null>(null)
  // What was last asked of the mic: true to listen, false to stop. Undefined until either is asked.
  const wantedRef = useRef<boolean | undefined>(undefined)
  // The calls made on the mic so far, which run one at a time (see syncMic).
  const micCallsRef = useRef<Promise<void>>(Promise.resolve())

  // MicVAD takes its callbacks once, when it is made. They go through this ref, so they run the current
  // render's handlers and not those of the render that opened the mic.
  const latestRef = useRef({ onVADResult, onSpeechStart, onSpeechEnd, threshold: config.vadThreshold })
  latestRef.current = { onVADResult, onSpeechStart, onSpeechEnd, threshold: config.vadThreshold }

  useEffect(()=>{console.log("set listening" , isListening)},[isListening])
  const handleVADResult = useCallback((result: VADResult) => {
    // console.log('VAD Result:', result)
    setIsDetecting(result.isSpeech)

    // Call callback if provided
    latestRef.current.onVADResult?.(result)
  }, [])

  /**
   * Brings the mic to what was last asked of it. MicVAD's start() and pause() are async, and a pause() that
   * overtakes a start() leaves the new stream live, where later pauses do not reach it. So each call waits
   * for the one before.
   */
  const syncMic = useCallback(() => {
    micCallsRef.current = micCallsRef.current.then(async () => {
      const vad = vadRef.current
      if (!vad) return
      try {
        if (!wantedRef.current) {
          await vad.pause()
          return
        }
        await vad.start()
        // A stop may have come meanwhile. Its own call is next in line.
        if (wantedRef.current) setIsListening(true)
      } catch (error) {
        console.error(wantedRef.current ? 'Failed to start VAD:' : 'Failed to stop VAD:', error)
        setIsListening(false)
        // After a failed start MicVAD still says it listens, and would not try again until it is paused.
        try {
          await vad.pause()
        } catch {
          // There was no stream to stop.
        }
      }
    })
    return micCallsRef.current
  }, [])

  const createVAD = useCallback(async () => {
    const originalWarn = console.warn
    try {
      const { MicVAD } = await import('@ricky0123/vad-web')

      console.warn = (...args) => {
        if (args[0]?.includes?.('onnxruntime') || 
            args[0]?.includes?.('Removing initializer')) {
          return // Suppress these warnings
        }
        originalWarn(...args)
      }

      const threshold = latestRef.current.threshold
      // A frame still being processed when the mic was stopped must not count as speech.
      const stopped = () => wantedRef.current === false
      const vad = await MicVAD.new({
        positiveSpeechThreshold: threshold,
        minSpeechMs: 300,
        preSpeechPadMs: 100, // Changed from preSpeechPadFrames to preSpeechPadMs
        model: 'v5',
        onFrameProcessed: (probs: VADProbs) => {
          if (!stopped() && probs.isSpeech && probs.isSpeech > threshold) {
            handleVADResult({
              isSpeech: true,
              confidence: probs.isSpeech
            })
          }
        },
        onSpeechStart: () => {
          if (stopped()) return
          console.log('Speech started')
          setIsDetecting(true)
          latestRef.current.onSpeechStart?.()
        },
        // Speech shorter than minSpeechMs, such as a cough: it comes in place of a speech end.
        onVADMisfire: () => setIsDetecting(false),
        onSpeechEnd: (audio: Float32Array) => {
          //   console.log('Speech ended', audio)
          if (stopped()) return
          setIsDetecting(false)

          // Convert Float32Array to ArrayBuffer for compatibility
          const buffer = new ArrayBuffer(audio.length * 4)
          const view = new Float32Array(buffer)
          view.set(audio)

          handleVADResult({
            isSpeech: false,
            confidence: 1.0,
            audio: buffer
          })

          latestRef.current.onSpeechEnd?.(buffer)
        }
      })
      vadRef.current = vad
      // MicVAD starts capturing as soon as it is made. A stop may have come while it loaded.
      if (stopped()) await syncMic()
    } catch (error) {
      console.error('Failed to initialize VAD:', error)
    } finally {
      console.warn = originalWarn
    }
  }, [handleVADResult, syncMic])

  // One MicVAD, however many times it is asked for while it loads. A failed load is tried again next time.
  const initializeVAD = useCallback(() => {
    if (vadRef.current) return Promise.resolve()
    initRef.current ??= createVAD().finally(() => {
      initRef.current = null
    })
    return initRef.current
  }, [createVAD])

  const startListening = useCallback(async () => {
    wantedRef.current = true
    if (!vadRef.current) {
      await initializeVAD()
    }
    await syncMic()
  }, [initializeVAD, syncMic])

  const stopListening = useCallback(() => {
    wantedRef.current = false
    if (vadRef.current) {
      void syncMic()
      setIsListening(false)
      setIsDetecting(false)
      console.log('VAD stopped listening')
    }
  }, [syncMic])

  // Auto-start/stop based on microphone enabled setting. Both actions keep their identity, so this runs when
  // the setting changes and not on every render: a mic stopped by the user stays stopped.
  useEffect(() => {
    if (config.microphoneEnabled && config.vadEnabled) {
      startListening()
    } else {
      stopListening()
    }
  }, [config.microphoneEnabled, config.vadEnabled, startListening, stopListening])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      // Also stops a mic that is still loading or resuming.
      wantedRef.current = false
      void syncMic()
    }
  }, [syncMic])

  const actions = useMemo(
    () => ({
      startListening,
      stopListening,
      initializeVAD
    }),
    [startListening, stopListening, initializeVAD]
  )

  const state = useMemo(() => ({
    isListening,
    isDetecting
  }), [isListening, isDetecting])

  return useMemo(
    () => ({
      state,
      actions
    }),
    [state, actions]
  )
}
