import type { VRM } from '@pixiv/three-vrm'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSimpleStore } from '@hexafield/simple-store/react'
import type { Feeling } from '@ci-avatar/engine/walk'

import { useAnimationService } from './animation/useAnimationService'
import { useConversationService } from './conversation/useConversationService'
import { expectMoreSpeech } from './conversation/conversationStatus'
import type { ConversationId, ConversationMessage } from './conversation/conversationType'
import type { EmotionType, PerformanceData } from './emote/emoteTypes'
import { useEmoteService } from './emote/useEmoteService'
import { useLLMService } from './llm/llmService'
import type { LLMPerformRequest, LLMResponse, LLMStatusUpdate } from './llm/llmTypes'
import { createReactionFromMessage } from '../integration/reactionIntegration'
import { useSTTService } from './stt/sttService'
import { useVADService } from './vad/vadService'
import { resumeAudioGraph } from './tts/audioGraph'
import { useTTSService } from './tts/ttsService'
import { useVisemeService } from './visemes/useVisemeService'
import { defaultVadConfig, type VADConfig, type VADResult } from './vad/vadConfig'
import { defaultTTSConfig, type TTSConfig, type WhisperData } from './tts/ttsConfig'
import { defaultSTTConfig, type STTConfig } from './stt/sttConfig'
import { defaultLLMConfig, type LLMConfig } from './llm/config/llmConfig'
import { resetActiveFace } from './face/faceCompositorRegistry'
import { beginTurn, mark as markLatency } from './telemetry/latency'
import { transcribeRemote } from './stt/remoteStt'
import { GLB_ALL_CLIPS, VRMA_CLIPS } from './animation/config/animationClips'
import { moodConfigurations } from './emote/configs/moodConfigurations'
import { createCueParser, type CueEvent, type CueNames, type CueParseResult, type CueParser } from './cues/inlineCues'
import { buildWordStarts, scheduleCues, type ScheduledCue, type WordStart } from './cues/cueSchedule'
import { cleanText } from './tts/textUtils'
import { PersonalitySettingsState } from './animation/personalityState'
import { AvatarState } from '../components/scene/avatar/avatarState'
import { characterName } from './characters'
import { acknowledge, director, helpLine, onStageEvent, refuse, sentencesOf, takeOrders, TOURED } from './stage'

// STT service result interface (defined locally in sttService.ts)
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

interface MorphTargetObject {
  morphTargetInfluences: number[]
}

// Configuration interfaces
export interface AgentConfig {
  // Audio/VAD configuration
  vad?: Partial<VADConfig>
  // TTS configuration
  tts?:  Partial<TTSConfig>
  // STT configuration
  stt?:  Partial<STTConfig>
  // LLM configuration
  llm?: Partial<LLMConfig>
  // App behavior configuration
  autoSubmitEnabled?: boolean
  bargeInEnabled?: boolean
}

// Callback interfaces
export interface AgentCallbacks {
  // VAD callbacks
  onVADResult?: (result: VADResult) => void
  onSpeechStart?: () => void
  onSpeechEnd?: (audio: ArrayBuffer) => void

  // STT callbacks
  onSTTResult?: (result: STTPerformResult) => void
  onInterimTranscript?: (text: string) => void

  // LLM callbacks
  onLLMStatus?: (status: LLMStatusUpdate) => void
  onLLMResponse?: (response: LLMResponse) => void

  // TTS callbacks
  onTTSSpeechStart?: (text: string, whisperData: WhisperData) => void
  onTTSSpeechEnd?: () => void

  // Conversation callbacks
  onMessageAdded?: (message: ConversationMessage) => void
  onMessageUpdated?: (messages: ConversationMessage[]) => void

  // General callbacks
  onError?: (error: Error) => void
  /**
   * The mic was wanted and could not be opened: the browser refused it, or the voice detector did not load or
   * start. Nothing is listening and nothing retries, so an app turns its mic setting off here.
   */
  onMicUnavailable?: (error: unknown) => void
  /**
   * The browser's speech recognizer was refused, so the microphone is open but nothing will be transcribed.
   * An app turns its mic setting off here and says why.
   */
  onSpeechRecognitionDenied?: () => void
}

// Return type for the hook
export interface AgentService {
  // State
  state: {
    // VAD state
    vadIsListening: boolean
    vadIsDetecting: boolean

    // STT state
    sttIsListening: boolean
    sttAllowed: boolean
    sttDesired: boolean
    currentTranscript: string

    // LLM state
    llmReady: boolean
    llmLoading: boolean
    llmThinking: boolean
    llmMessages: Array<{ role: string; content: string }>

    // TTS state
    ttsIsSpeaking: boolean
    ttsAudioQueue: number

    // Conversation state
    messages: ConversationId[]
  }

  // Actions
  actions: {
    // VAD actions
    startVADListening: () => void
    stopVADListening: () => void
    initializeVAD: () => void

    // STT actions
    startSTTListening: () => void
    stopSTTListening: () => void
    setSTTDesired: (desired: boolean) => void

    // LLM actions
    loadLLM: () => void
    processUserInput: (request: LLMPerformRequest) => void
    clearLLMHistory: () => void

    // TTS actions
    speak: (text: string) => Promise<number | null>
    stopSpeaking: () => void
    playAudioBuffer: (audioBuffer: ArrayBuffer) => Promise<void>
    getTTSQueueStatus: () => {
      queueLength: number
      isProcessing: boolean
      nextExpectedId: number
      messages: Array<{ id: number; status: string; text: string }>
    }

    // Chat actions
    addMessage: (text: string, isUser: boolean) => void
    streamMessage: (fragment: string, finished: boolean, notice?: boolean) => void
    clearAllMessages: () => void
    getMessagebyId: (id: ConversationId) => ConversationMessage

    // Convenience actions  
    submitMessage: (message: string, source?: 'voice') => void
    toggleMicrophone: (isRecording: boolean) => void
    triggerBargein: () => void

    // Viseme actions (for external avatar control)
    setupVisemesForVRM: (vrm: VRM) => void
    setupVisemesForMorphTargets: (morphs: MorphTargetObject[], dictionary: Record<string, number[]>) => void
    updateVisemes: (_delta: number) => void
    applyVisemesToRig: (_delta: number, amplify?: number) => void
    resetVisemes: () => void

    // Emote actions (for external avatar control)
    setupEmotesForVRM: (vrm: VRM) => void
    setupEmotesForMorphTargets: (morphs: MorphTargetObject[], dictionary: Record<string, number[]>) => void
    setEmotion: (emotion: EmotionType) => void
    performAction: (performanceData: PerformanceData) => void
    triggerGaze: () => void
    updateEmotes: (_delta: number) => void
    applyEmotesToVRM: (vrm: VRM) => void
    applyEmotesToMorphTargets: (morphs: MorphTargetObject[], dictionary: Record<string, number[]>) => void
    resetEmotes: () => void
    onEmoteBargein: () => void
  }

  // Service instances (for advanced usage)
  services: {
    conversation: ReturnType<typeof useConversationService>
    vad: ReturnType<typeof useVADService>
    stt: ReturnType<typeof useSTTService>
    llm: ReturnType<typeof useLLMService>
    tts: ReturnType<typeof useTTSService>
    visemes: ReturnType<typeof useVisemeService>
    emotes: ReturnType<typeof useEmoteService>
    animations: ReturnType<typeof useAnimationService>
  }
}

/**
 * Sample rate the VAD emits. `@ricky0123/vad-web` resamples to 16 kHz for Silero
 * regardless of the device's own rate, and the transcript is garbage if the
 * server is told the wrong one.
 */
const VAD_SAMPLE_RATE = 16000

/**
 * The longest a transcript waits for those of the utterances before it. An earlier request that has still not
 * answered this long after a later one did is aborted, and the ones behind it are sent in order.
 */
const TRANSCRIPT_HOLD_MS = 15_000

/** The face for each look the visitor can ask for, and how long it stays before it fades, ms. */
const LOOKS: Record<Feeling, EmotionType> = {
  happy: 'happy',
  sad: 'sad',
  angry: 'angry',
  surprised: 'alert',
  scared: 'fear',
  disgusted: 'disgust',
  loving: 'love',
  sleepy: 'sleep',
  calm: 'neutral'
}
const LOOK_MS = 4000

/**
 * How long an order is given to fail before the avatar agrees to it: a few frames, as the scene finds out on the
 * next one. Without them it would say "Don’t mind if I do" and then that there is nowhere to sit.
 */
const FIRST_STEP_MS = 60

/** An utterance that is not yet sent or dropped. */
interface PendingTranscript {
  controller: AbortController
  /** Its request has ended, with words or without. */
  answered: boolean
  /** Set once a later one has words while this one's request is still out: aborts that request. */
  giveUp?: ReturnType<typeof setTimeout>
}

// Default app behavior configuration
const defaultAppConfig = {
  autoSubmitEnabled: true,
  bargeInEnabled: true
}

/**
 * What a cue tag may name. A gesture is any clip in either skeleton catalog that plays once: an avatar
 * plays only the clips of its own catalog, so a clip it does not carry does nothing, and a looping clip
 * (the idle loops, walking) would never end. An emote is any mood in the emote palette, which is what
 * applyEmotion accepts.
 */
const CUE_CLIPS = { ...VRMA_CLIPS, ...GLB_ALL_CLIPS }
const CUE_NAMES: CueNames = {
  gesture: Object.keys(CUE_CLIPS).filter((name) => CUE_CLIPS[name].loopCount !== Infinity),
  emote: Object.keys(moodConfigurations)
}

/** A breath of the reply, as it is handed to TTS, and the cues that are timed against it. */
interface CueBreath {
  /** The text as TTS reports it when it starts the breath. */
  spoken: string
  /** The speakable text. Word offsets are found in it. */
  text: string
  /** Where the breath starts in the reply, counted in speakable characters. */
  start: number
  cues: CueEvent[]
  startedAt: number | null
  wordStarts: WordStart[]
}

/** One assistant reply, from its first chunk to its final one. */
interface CueTurn {
  interrupt: number
  parser: CueParser
  /** Speakable characters emitted so far. */
  emitted: number
  /** Cues waiting for the breath that speaks the word after them. */
  queued: CueEvent[]
  /** Breaths handed to TTS that it has not started yet, in order. */
  awaiting: CueBreath[]
  /** The most recent breath. The cues at the very end of a reply belong to it. */
  last: CueBreath | null
  /** Timers of cues that have not fired yet. */
  timers: Set<ReturnType<typeof setTimeout>>
}

/** Clears the timers of cues that have not fired, and the cues still waiting for speech. */
const cancelCueTurn = (turn: CueTurn) => {
  for (const timer of turn.timers) clearTimeout(timer)
  turn.timers.clear()
  turn.queued = []
  turn.awaiting = []
  turn.last = null
}

/**
 * Unified agent hook that combines all conversational AI services
 *
 * This hook integrates VAD, STT, LLM, TTS, Visemes, and Emotes services
 * with automatic service coordination and state management.
 *
 * @param config - Configuration object for all services
 * @param callbacks - Callback functions for service events
 * @returns AgentService object with state, actions, and service instances
 */





export const useAgent = (config: AgentConfig = {}, callbacks: AgentCallbacks = {}): AgentService => {
  const [personalitySettings] = useSimpleStore(PersonalitySettingsState)
  const [{ selectedModel: avatar }] = useSimpleStore(AvatarState)
  // Merge configurations with defaults
  const vadConfig = { ...defaultVadConfig, ...config.vad }
  const ttsConfig = { ...defaultTTSConfig, ...config.tts }
  const sttConfig = { ...defaultSTTConfig, ...config.stt }
  const llmConfig = useMemo(
    () => ({ ...defaultLLMConfig, ...config.llm, personality: personalitySettings.selected, avatar }),
    [config.llm, personalitySettings.selected, avatar]
  )
  const appConfig = {
    autoSubmitEnabled: config.autoSubmitEnabled ?? defaultAppConfig.autoSubmitEnabled,
    bargeInEnabled: config.bargeInEnabled ?? defaultAppConfig.bargeInEnabled
  }

  // Internal state
  const [currentInterimTranscript, setCurrentInterimTranscript] = useState('')
  // An interrupt number names a turn, so each is higher than the last.
  const interruptCounterRef = useRef(0)
  // The reply being streamed. A reaction is derived once per assistant message from its whole
  // text (M5), not per LLM breath, which arrive every ~1-3s. `interrupt` names the turn, so a
  // reply cut off by a barge-in never carries into the next one. `streaming` is true while the
  // chat holds an unfinished message for it.
  const replyRef = useRef({ interrupt: -1, text: '', streaming: false })
  // The last line of the avatar's own that came while a reply was being streamed. It is said after the reply.
  const heldLineRef = useRef('')
  // How the avatar agrees to the order just given, until that is said or the scene has refused it.
  const assentRef = useRef('')
  // The utterances not yet sent or dropped, in the order they were spoken, one request each to the server's
  // transcription, and when the last of them has been dealt with.
  const transcribingRef = useRef(new Set<PendingTranscript>())
  const transcriptsDealtRef = useRef<Promise<void>>(Promise.resolve())
  // With barge-in off: whether the utterance now being heard began while the avatar was speaking.
  const heardOverReplyRef = useRef(false)

  // Initialize conversation service
  const conversation = useConversationService()

  // Initialize viseme and emote services
  const visemes = useVisemeService()
  const emotes = useEmoteService()
  const animations = useAnimationService()
  useEffect(() => {
    animations.actions.setPersonality(personalitySettings.selected)
  }, [animations.actions, personalitySettings.selected])
  const onLLMStatus = callbacks.onLLMStatus
  const handleLLMStatus = useCallback(
    (status: LLMStatusUpdate) => {
      console.log('LLM status:', status)
      onLLMStatus?.(status)
    },
    [onLLMStatus]
  )

  // Cue tags. A cue is armed when TTS starts the breath that speaks the word after it, and it
  // fires at that word. The turn is kept in a ref so its timers outlive renders.
  const cueTurnRef = useRef<CueTurn | null>(null)

  const dispatchCue = (cue: ScheduledCue) => {
    if (cue.kind === 'emote') {
      emotes.actions.performAction({ emotion: cue.name as EmotionType })
      return
    }
    const clip = CUE_CLIPS[cue.name]
    // Immediate, not queued: the cue is timed to its word, so it plays as that word is spoken.
    if (clip) animations.actions.performAction({ clip, immediate: true })
  }

  const armCues = (turn: CueTurn, cues: CueEvent[], wordStarts: WordStart[], startedAt: number) => {
    for (const cue of scheduleCues(cues, wordStarts)) {
      const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
        turn.timers.delete(timer)
        dispatchCue(cue)
      }, Math.max(0, startedAt + cue.timeMs - Date.now()))
      turn.timers.add(timer)
    }
  }

  const cueTurnFor = (interrupt: number): CueTurn => {
    const current = cueTurnRef.current
    if (current?.interrupt === interrupt) return current
    // A new interrupt cuts the previous reply off, so its pending cues go with it.
    if (current) cancelCueTurn(current)
    const turn: CueTurn = {
      interrupt,
      parser: createCueParser(CUE_NAMES),
      emitted: 0,
      queued: [],
      awaiting: [],
      last: null,
      timers: new Set()
    }
    cueTurnRef.current = turn
    return turn
  }

  /** Returns the speakable text of a parsed chunk, and keeps its cues for the breath that speaks them. */
  const takeCueText = (turn: CueTurn, parsed: CueParseResult): string => {
    turn.queued.push(...parsed.cues)
    for (const tag of parsed.unknown) {
      console.warn(`Cue tag ${tag.kind}:${tag.name} is not a known ${tag.kind}, so it is dropped.`)
    }
    return parsed.text
  }

  /** Hands a breath to TTS. The cues that come before the next word are timed against it. */
  const speakCueBreath = (turn: CueTurn, text: string) => {
    const start = turn.emitted
    turn.emitted += text.length
    const spoken = cleanText(text)
    // Registered before TTS is given the text, so the speech start can never arrive first.
    if (spoken.trim()) {
      const end = turn.emitted
      const breath: CueBreath = {
        spoken,
        text,
        start,
        cues: turn.queued.filter((cue) => cue.offset < end),
        startedAt: null,
        wordStarts: []
      }
      turn.queued = turn.queued.filter((cue) => cue.offset >= end)
      turn.awaiting.push(breath)
      turn.last = breath
    }
    tts.actions.speak(text)
  }

  /** A cue at the very end of a reply has no word after it, so it fires with the last word. */
  const attachTrailingCues = (turn: CueTurn) => {
    const cues = turn.queued
    turn.queued = []
    if (cues.length === 0) return
    const breath = turn.last
    if (!breath) {
      // Nothing was spoken for the cues to wait on, so they fire at once. After a barge-in,
      // the cues of the cut-off speech are dropped instead.
      if (turn.emitted === 0) armCues(turn, cues, [], Date.now())
      return
    }
    if (breath.startedAt === null) breath.cues.push(...cues)
    else armCues(turn, cues, breath.wordStarts, breath.startedAt)
  }

  /** TTS has started an utterance: arms the cues of the breath it speaks, timed by its word timings. */
  const cueSpeechStarted = (text: string, whisperData: WhisperData) => {
    const turn = cueTurnRef.current
    const index = turn ? turn.awaiting.findIndex((breath) => breath.spoken === text) : -1
    if (!turn || index < 0) return
    const breath = turn.awaiting[index]
    // TTS speaks in order, so any breath ahead of this one was skipped and will not start.
    turn.awaiting.splice(0, index + 1)
    breath.startedAt = Date.now()
    breath.wordStarts = buildWordStarts(breath.text, breath.start, whisperData)
    armCues(turn, breath.cues, breath.wordStarts, breath.startedAt)
  }

  // Initialize LLM service
  const llmService = useLLMService({
    config: llmConfig,
    onStatus: handleLLMStatus,
    onResponse: (response: LLMResponse) => {
      // First token of the reply — the number that decides whether the companion
      // feels responsive or sluggish.
      markLatency('llm-first-token')

      // Cue tags are taken out of the stream before anything reads it. What is left is spoken,
      // shown and judged for emotion, and each cue is timed against the word after it.
      const turn = cueTurnFor(response.interrupt)
      const breath = takeCueText(turn, turn.parser.push(response.breath)) +
        (response.final ? takeCueText(turn, turn.parser.finish()) : '')
      if (breath) {
        speakCueBreath(turn, breath)
      }
      if (response.final) attachTrailingCues(turn)

      // One reaction per assistant message (M5). Breaths accumulate into the reply, and the
      // facial emote and body gesture fire once, when the reply is final. The final chunk can
      // carry no breath of its own, so it is handled outside the `if (breath)` above.
      const reply = replyRef.current
      if (reply.interrupt !== response.interrupt) {
        reply.interrupt = response.interrupt
        reply.text = ''
      }
      if (breath) reply.text += breath
      if (response.final) {
        const replyText = reply.text.trim()
        reply.text = ''
        if (replyText) {
          // Analyze the reply for emotional content and trigger the matching emote
          const message = {
            id: Date.now().toString(),
            text: replyText,
            isUser: false,
            timestamp: Date.now()
          }

          const { performance: emotePerf, animation } = createReactionFromMessage(
            message,
            conversation.state.messages.length,
            response.emotion
          )

          emotes.actions.performAction(emotePerf)
          // Queued, not immediate: the gesture starts once the clip now playing finishes, so it
          // never cuts a gesture short and does not depend on a wall-clock gap.
          if (animation) animations.actions.performAction({ ...animation, immediate: false })
        }
      }

      conversation.actions.streamMessage(breath, response.final, response.notice)
      reply.streaming = !response.final
      expectMoreSpeech(reply.streaming)
      if (response.final && heldLineRef.current) {
        sayLine(heldLineRef.current)
        heldLineRef.current = ''
      }
      callbacks.onLLMResponse?.(response)
    }
  })

  // Initialize TTS service
  const tts = useTTSService({
    config: ttsConfig,
    onSpeechStart: (text: string, whisperData: WhisperData) => {
      cueSpeechStarted(text, whisperData)
      visemes.actions.generateSequence(whisperData)
      callbacks.onTTSSpeechStart?.(text, whisperData)
    },
    onSpeechEnd: () => {
      emotes.actions.reset()
      callbacks.onTTSSpeechEnd?.()
    }
  })

  /**
   * Cancels the turn in progress. Every way of cutting a reply off comes through here: a new message
   * or utterance, Stop, and barge-in. Nothing more of the cancelled turn is spoken or shown.
   */
  const cancelTurn = () => {
    // The model request. The LLM service lets nothing more of this turn through.
    llmService.actions.cancel()
    // Speech: the audio playing now, the queue, and the requests still making audio.
    tts.actions.stopSpeaking()
    // The cues not fired yet, so they do not play over the next reply.
    if (cueTurnRef.current) cancelCueTurn(cueTurnRef.current)
    cueTurnRef.current = null
    // The face and body: relax the emote, stop mouthing the rest of the sentence (H5), and drop the
    // queued gestures (M20). The compositor closes the mouth on THIS frame rather than over its
    // release ramp: a barge-in that takes 200 ms to land reads as not being heard.
    emotes.actions.onBargeIn()
    visemes.actions.reset()
    resetActiveFace()
    animations.actions.clearQueue()
    // The chat: end the unfinished message, or the next reply would be added to it.
    if (replyRef.current.streaming) conversation.actions.streamMessage('', true)
    replyRef.current = { interrupt: -1, text: '', streaming: false }
    expectMoreSpeech(false)
    heldLineRef.current = ''
    assentRef.current = ''
  }

  /** Say and show a line of the avatar's own, which no model wrote. */
  const sayLine = (line: string) => {
    // A reply being streamed owns the chat's open message, so the line follows it.
    if (replyRef.current.streaming) {
      heldLineRef.current = line
      return
    }
    // By the sentence, as replies are spoken, so a recorded one is found by its text.
    for (const sentence of sentencesOf(line)) void tts.actions.speak(sentence)
    conversation.actions.streamMessage(line, true)
  }

  /** Agree to the order just given, unless that has been done or the order has come to nothing. */
  const assent = () => {
    const line = assentRef.current
    assentRef.current = ''
    if (line) sayLine(line)
  }

  const speakingNow = () => tts.actions.getQueueStatus().isProcessing

  /** A face that was asked for: "smile", "look surprised". */
  const look = (emotion: EmotionType) => emotes.actions.performAction({ emotion, holdTime: LOOK_MS })

  const nextInterrupt = () => {
    interruptCounterRef.current = Math.max(Date.now(), interruptCounterRef.current + 1)
    return interruptCounterRef.current
  }

  /**
   * Drops the utterances not yet sent. What the user types, or says to the browser's recognizer, replaces them,
   * and Stop and turning the mic off drop them too.
   */
  const dropTranscripts = () => {
    for (const { controller } of transcribingRef.current) controller.abort()
    transcribingRef.current.clear()
  }

  /**
   * Cancels the turn in progress and sends the user's words as the next one. A transcript of the app's own
   * transcription leaves the others pending: they were spoken after it.
   */
  const startTurn = (text: string, showInChat: boolean, transcript = false) => {
    if (!transcript) dropTranscripts()
    cancelTurn()
    if (showInChat) conversation.actions.addMessage(text, true)
    // An order to the avatar's body is carried out here, and never waits for a model. What is left of the
    // sentence is conversation.
    const heard = takeOrders(text, characterName(avatar))
    if (heard && !heard.question) {
      assentRef.current = acknowledge(heard.actions) ?? ''
      setTimeout(() => turnsRef.current.assent(), FIRST_STEP_MS)
      return
    }
    llmService.actions.processUserInput({
      text: heard?.question ?? text,
      human: true,
      final: true,
      bargein: appConfig.bargeInEnabled,
      interrupt: nextInterrupt()
    })
  }

  /** Drops what the user has said that is not a turn yet, so that Stop or mic off is not followed by its reply. */
  const discardVoiceInput = () => {
    dropTranscripts()
    stt.actions.discard()
    setCurrentInterimTranscript('')
  }

  // The handlers of this render. A transcript comes back after later renders, and the actions handed to
  // the app may be kept, so both reach the handlers through this ref rather than close over them.
  const turns = { startTurn, cancelTurn, discardVoiceInput, dropTranscripts, sayLine, assent, speakingNow, look }
  const turnsRef = useRef(turns)
  turnsRef.current = turns

  // What the avatar has to say about its own movements, whoever gave the order.
  useEffect(
    () =>
      onStageEvent((event) => {
        const turns = turnsRef.current
        if (event.type === 'hush') turns.cancelTurn()
        else if (event.type === 'say') {
          turns.assent()
          turns.sayLine(event.line)
        } else if (event.type === 'feel') turns.look(LOOKS[event.feeling])
        else if (event.type === 'toured') turns.sayLine(TOURED)
        else if (event.type === 'help') turns.sayLine(helpLine(director.stage))
        else if (event.type === 'refused') {
          assentRef.current = ''
          turns.sayLine(refuse(event.trouble))
        }
      }),
    []
  )

  // Another avatar neither finishes what the last one was saying, nor says it in its own voice.
  const speakerRef = useRef(avatar)
  useEffect(() => {
    if (speakerRef.current === avatar) return
    speakerRef.current = avatar
    const turns = turnsRef.current
    if (replyRef.current.streaming || turns.speakingNow()) turns.cancelTurn()
  }, [avatar])

  /** `later` has words to send: each request still out ahead of it has TRANSCRIPT_HOLD_MS left, at most. */
  const limitTheWaitFor = (later: PendingTranscript) => {
    for (const earlier of transcribingRef.current) {
      if (earlier === later) break
      if (!earlier.answered) earlier.giveUp ??= setTimeout(() => earlier.controller.abort(), TRANSCRIPT_HOLD_MS)
    }
  }

  /**
   * Local transcription. The VAD has always captured this audio and dropped it on the floor; with
   * `stt.remote` on we send it to the appliance's own Whisper instead of relying on
   * webkitSpeechRecognition, which is Chromium-only and streams the microphone to Google.
   *
   * Utterances become turns in the order they were spoken, though a short one is often transcribed before
   * the long one ahead of it.
   */
  const transcribeUtterance = (audio: ArrayBuffer) => {
    // With barge-in off the browser's recognizer is off while the avatar speaks; this is the same here.
    if (!appConfig.bargeInEnabled && (heardOverReplyRef.current || speakingNow())) return

    const utterance: PendingTranscript = { controller: new AbortController(), answered: false }
    const { signal } = utterance.controller
    transcribingRef.current.add(utterance)
    const request = transcribeRemote(audio, VAD_SAMPLE_RATE, {
      language: sttConfig.language.split('-')[0],
      pcm16: sttConfig.pcm16 === true,
      signal
    })
    const earlier = transcriptsDealtRef.current
    const dealt = request.then(async (result) => {
      utterance.answered = true
      clearTimeout(utterance.giveUp)
      if (result.ok && result.text && !signal.aborted) {
        // The user has said something new, so the reply in progress ends now, even if this has to wait.
        turnsRef.current.cancelTurn()
        limitTheWaitFor(utterance)
        await earlier
        if (!signal.aborted) {
          markLatency('stt-final')
          turnsRef.current.startTurn(result.text, true, true)
        }
      }
      transcribingRef.current.delete(utterance)
    })
    transcriptsDealtRef.current = Promise.allSettled([earlier, dealt]).then(() => {})
  }

  // Initialize VAD service. It calls the handlers of the current render (see useVADService).
  const vad = useVADService({
    config: vadConfig,
    onVADResult: (result) => {
      callbacks.onVADResult?.(result)
    },
    onSpeechStart: () => {
      // Browser recognition can finalize before the detector closes the utterance.
      if (!sttConfig.remote) beginTurn()
      heardOverReplyRef.current = sttConfig.remote && !appConfig.bargeInEnabled && speakingNow()
      callbacks.onSpeechStart?.()
    },
    onConfirmedSpeech: () => {
      // A brief noise must not silence the guide. Interrupt the active answer
      // once VAD confirms speech, without dropping the incoming transcript.
      if (appConfig.bargeInEnabled && speakingNow()) turnsRef.current.cancelTurn()
    },
    onSpeechEnd: (audio: ArrayBuffer) => {
      // This trace measures processing after the detector closes. Acoustic
      // end-of-speech latency also includes the detector's silence window.
      if (sttConfig.remote) beginTurn()
      callbacks.onSpeechEnd?.(audio)
      if (sttConfig.remote) transcribeUtterance(audio)
    },
    onUnavailable: (error: unknown) => callbacks.onMicUnavailable?.(error)
  })

  // Initialize STT service: the browser's recognizer, which it never starts when `remote` is on. A stop
  // phrase needs no handling of its own, as every utterance cancels the turn in progress.
  const stt = useSTTService({
    config: sttConfig,
    onPerform: (result) => {
      if (!result.final) {
        setCurrentInterimTranscript(result.text)
      } else if (result.text.trim()) {
        // Auto-submit or set interim transcript
        setCurrentInterimTranscript(appConfig.autoSubmitEnabled ? '' : result.text)
        markLatency('stt-final')
        startTurn(result.text, appConfig.autoSubmitEnabled)
      }

      console.log('STT: result:', result)
      callbacks.onSTTResult?.(result)
    },
    onInterimTranscript: (text) => {
      setCurrentInterimTranscript(text)
      callbacks.onInterimTranscript?.(text)
    },
    onDenied: () => callbacks.onSpeechRecognitionDenied?.()
  })

  // Transcriptions still pending when the app goes away are not turns.
  useEffect(() => {
    const transcribing = transcribingRef.current
    return () => {
      for (const { controller } of transcribing) controller.abort()
    }
  }, [])

  // Turning the mic setting off drops what has been heard and is not a turn yet, as Stop does; the reply in
  // progress goes on. Turning it on tries again after a microphone error, which leaves STT not allowed.
  const micSettingRef = useRef(vadConfig.microphoneEnabled)
  useEffect(() => {
    const was = micSettingRef.current
    micSettingRef.current = vadConfig.microphoneEnabled
    if (was === vadConfig.microphoneEnabled) return
    if (was) turnsRef.current.discardVoiceInput()
    else stt.actions.setAllowed(appConfig.bargeInEnabled || !tts.state.isSpeaking)
  }, [vadConfig.microphoneEnabled, appConfig.bargeInEnabled, tts.state.isSpeaking, stt.actions])

  // Service coordination effects
  // The VAD gates the recognizer: it runs only while the VAD hears speech, whatever else asked for it.
  useEffect(() => { 
    stt.actions.setDesired(vad.state.isDetecting)
  }, [vad.state.isDetecting, stt.state.desired, stt.actions])

  useEffect(() => {
    // Always allow STT if barge-in is enabled, otherwise only allow if not speaking
    if (appConfig.bargeInEnabled) {
      stt.actions.setAllowed(true)
    } else {
      stt.actions.setAllowed(!tts.state.isSpeaking)
    }
  }, [appConfig.bargeInEnabled, tts.state.isSpeaking, stt.actions])

  // Convenience action implementations
  // Recorded lines use Web Audio even in browser speech mode. On iOS
  // the tap may have expired by the time the model and audio fetch complete.
  const playsBuffer = ttsConfig.mode !== 'browser' || Boolean(ttsConfig.recordings)
  const submitMessage = useCallback((message: string, source?: 'voice') => {
    if (!message.trim()) return
    // Synchronous with the button or key event. Never block the text reply
    // waiting for an unavailable output device, and never start a microphone.
    if (playsBuffer && source !== 'voice') void resumeAudioGraph().catch(() => {})
    // Tap-to-talk starts the clock when the user releases the microphone.
    if (source === 'voice') markLatency('stt-final')
    else beginTurn()
    turnsRef.current.startTurn(message.trim(), true)
  }, [playsBuffer])

  const processUserInput = useCallback(
    (request: LLMPerformRequest) => {
      // Only a request that will start a turn cancels the one in progress.
      if (request.final && request.text?.trim()) {
        turnsRef.current.dropTranscripts()
        turnsRef.current.cancelTurn()
      }
      llmService.actions.processUserInput(request)
    },
    [llmService.actions]
  )

  const toggleMicrophone = useCallback(
    (isRecording: boolean) => {
      // Asking to listen also tries again after a microphone error.
      if (isRecording && appConfig.bargeInEnabled) stt.actions.setAllowed(true)
      stt.actions.setDesired(isRecording)
      setCurrentInterimTranscript('')
    },
    [appConfig.bargeInEnabled, stt.actions]
  )

  const triggerBargein = useCallback(() => {
    turnsRef.current.cancelTurn()
  }, [])

  // The status pill's Stop calls this instead of a barge-in. It cancels the turn, and also drops what the
  // user has said that has not become a turn yet. The mic is stopped separately (stopVADListening).
  const stopSpeaking = useCallback(() => {
    turnsRef.current.discardVoiceInput()
    turnsRef.current.cancelTurn()
  }, [])

  // WebKit can pause a buffer on backgrounding and resume the old reply when
  // the visitor returns. Discard the whole turn, including unfinished speech
  // recognition and queued sentences. A visible event never starts playback.
  useEffect(() => {
    if (typeof document === 'undefined') return
    const onVisibility = () => {
      if (document.hidden) stopSpeaking()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', stopSpeaking)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', stopSpeaking)
    }
  }, [stopSpeaking])

  // Memoize the services object to prevent unnecessary re-renders
  const services = useMemo(
    () => ({
      conversation,
      vad,
      stt,
      llm: llmService,
      tts,
      visemes,
      emotes,
      animations
    }),
    [conversation, vad, stt, llmService, tts, visemes, emotes, animations]
  )

  // Memoize the actions object to prevent unnecessary re-renders
  const actions = useMemo(
    () => ({
      // VAD actions
      startVADListening: vad.actions.startListening,
      stopVADListening: vad.actions.stopListening,
      initializeVAD: vad.actions.initializeVAD,

      // STT actions
      startSTTListening: stt.actions.startListening,
      stopSTTListening: stt.actions.stopListening,
      setSTTDesired: stt.actions.setDesired,

      // LLM actions
      loadLLM: llmService.actions.load,
      processUserInput,
      clearLLMHistory: llmService.actions.clearHistory,

      // TTS actions
      speak: tts.actions.speak,
      stopSpeaking,
      playAudioBuffer: tts.actions.playAudioBuffer,
      getTTSQueueStatus: tts.actions.getQueueStatus,

      // Chat actions
      addMessage: conversation.actions.addMessage,
      streamMessage: conversation.actions.streamMessage,
      clearAllMessages: conversation.actions.clearAllMessages,
      getMessagebyId: conversation.actions.getMessagebyId,
      // Convenience actions
      submitMessage,
      toggleMicrophone,
      triggerBargein,

      // Viseme actions
      setupVisemesForVRM: visemes.actions.setupForVRM,
      setupVisemesForMorphTargets: visemes.actions.setupForMorphTargets,
      updateVisemes: visemes.actions.update,
      applyVisemesToRig: visemes.actions.applyToRig,
      resetVisemes: visemes.actions.reset,

      // Emote actions
      setupEmotesForVRM: emotes.actions.setupForVRM,
      setupEmotesForMorphTargets: emotes.actions.setupForMorphTargets,
      setEmotion: emotes.actions.setEmotion,
      performAction: emotes.actions.performAction,
      triggerGaze: emotes.actions.triggerGaze,
      updateEmotes: emotes.actions.update,
      applyEmotesToVRM: emotes.actions.applyToVRM,
      applyEmotesToMorphTargets: emotes.actions.applyToMorphTargets,
      resetEmotes: emotes.actions.reset,
      onEmoteBargein: emotes.actions.onBargeIn
    }),
    [
      vad.actions.startListening,
      vad.actions.stopListening,
      vad.actions.initializeVAD,
      stt.actions.startListening,
      stt.actions.stopListening,
      stt.actions.setDesired,
      llmService.actions.load,
      processUserInput,
      llmService.actions.clearHistory,
      tts.actions.speak,
      stopSpeaking,
      tts.actions.playAudioBuffer,
      tts.actions.getQueueStatus,
      conversation.actions.addMessage,
      conversation.actions.streamMessage,
      conversation.actions.clearAllMessages,
      submitMessage,
      toggleMicrophone,
      triggerBargein,
      visemes.actions.setupForVRM,
      visemes.actions.setupForMorphTargets,
      visemes.actions.update,
      visemes.actions.applyToRig,
      visemes.actions.reset,
      emotes.actions.setupForVRM,
      emotes.actions.setupForMorphTargets,
      emotes.actions.setEmotion,
      emotes.actions.performAction,
      emotes.actions.triggerGaze,
      emotes.actions.update,
      emotes.actions.applyToVRM,
      emotes.actions.applyToMorphTargets,
      emotes.actions.reset,
      emotes.actions.onBargeIn
    ]
  )

  const state = useMemo(
    () => ({
      vadIsListening: vad.state.isListening,
      vadIsDetecting: vad.state.isDetecting,
      sttIsListening: stt.state.isListening,
      sttAllowed: stt.state.allowed,
      sttDesired: stt.state.desired,
      currentTranscript: currentInterimTranscript,
      llmReady: llmService.state.ready,
      llmLoading: llmService.state.loading,
      llmThinking: llmService.state.thinking,
      llmMessages: llmService.state.messages,
      ttsIsSpeaking: tts.state.isSpeaking,
      ttsAudioQueue: tts.state.audioQueue,
      messages: conversation.state.messages,
    }),
    [ 
      vad.state.isListening,
      vad.state.isDetecting,
      stt.state.isListening,
      stt.state.allowed,
      stt.state.desired,
      currentInterimTranscript,
      llmService.state.ready,
      llmService.state.loading,
      llmService.state.thinking,
      llmService.state.messages,
      tts.state.isSpeaking,
      tts.state.audioQueue,
      conversation.state.messages,  
    ]
  )

  // Return the unified service interface
  return {
    state,
    actions,
    services
  }
}
