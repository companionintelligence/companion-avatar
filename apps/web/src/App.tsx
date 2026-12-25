import { BayControls } from './BayControls'
import type { XRStore } from '@react-three/xr'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { ConversationMachine, toDisplayStatus } from '@ci-avatar/engine'

import {
  Viewport3D,
  inBay07,
  tourPlayback,
  useJuneTalk,
  AvatarCaptionOverlay,
  AvatarStatusPill,
  ChatOverlay,
  ChatPanel,
  LogoOverlay,
  ControlOverlay,
  OnboardingOverlay,
  MicrophoneNotice,
  microphoneProblem,
  type MicrophoneProblem,
  connectionTargetFor,
  isAtWork,
  useAgent,
  useRememberedConnection,
  useResponsiveLayout,
  useSharedRow,
  AppConfigState,
  type AppConfig,
  useAppConfig,
  defaultVadConfig,
  defaultSTTConfig,
  defaultLLMConfig,
  LLMSettingsState,
  STTSettingsState,
  TTSSettingsState,
  sceneConfig,
  sceneInAddress,
  useScreenAwake,
  type SceneActions,
  type SceneConfig,
  type ActivationState,
  setConversationStatus,
  AT_REST,
  turnEvents,
  wakeAudioOnFirstGesture,
  type AvatarConversationStatus,
  askConsent,
  consentApplies,
  ConsentSheet,
  CrisisHelp,
  useModelAnswers,
  useVoiceBlocked,
  voiceDestination,
  reportDestination,
  ReportSheet,
  type ConversationMessage
} from '@ci-avatar/core'

import { rememberOnboarded, wasOnboarded } from './lib/onboardingFlag'
import { moveXREmulatorButton } from './moveXREmulatorButton'

// Module-local: only `App` is imported from this file (see main.tsx).
const config = {
  vad: defaultVadConfig,
  stt: defaultSTTConfig,
  llm: defaultLLMConfig
}

export const App = () => {
  const { isMobile } = useResponsiveLayout()

  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [portraitHeight, setPortraitHeight] = useState(() => window.innerHeight >= 640)
  useEffect(() => {
    const resize = () => setPortraitHeight(window.innerHeight >= 640)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  // Bay 07 at ?env=retrofutura. The phone and desktop apps open there too, until the person has chosen another character.
  const [tour] = useState(inBay07)
  const [framing, setFraming] = useState<NonNullable<SceneConfig['bayFraming']>>('room')
  const activeSceneConfig = useMemo(
    () => (tour ? { ...sceneConfig, environment: 'retrofutura' as const, bayFraming: framing } : sceneInAddress()),
    [tour, framing]
  )
  const dockTranscript = tour && isMobile && portraitHeight
  const xrStore = useRef<XRStore | null>(null)
  const appState = useAppConfig()
  // Phones start with the controls collapsed, so the voice status pill has room beside the Controls toggle. The
  // open control bar covers that corner at every width, so the pill hides while the bar is open. Once the user
  // toggles the bar, their choice wins over the default.
  const [controlsOverride, setControlsOverride] = useState<boolean | null>(null)
  const controlsOpen = controlsOverride ?? (!isMobile && !tour)
  const [llmSettings] = useSimpleStore(LLMSettingsState)
  const [ttsSettings] = useSimpleStore(TTSSettingsState)
  const [sttSettings] = useSimpleStore(STTSettingsState)
  const [sceneActions, setSceneActions] = useState<SceneActions | null>(null)
  const [showOnboarding, setShowOnboarding] = useState(false)
  // Why voice input last failed to start, until the person dismisses it or tries again.
  const [micProblem, setMicProblem] = useState<MicrophoneProblem | null>(null)
  const [activationState, setActivationState] = useState<ActivationState>('unverified')
  // A relaunch no longer needs Check connection: the demo starts Demo-only, and a server checked
  // here before is checked again quietly (see useRememberedConnection).
  const localGuide = tour && llmSettings.llm_provider === 'proxy' && llmSettings.proxy_url === '/api/chat' && sttSettings.remote
  useRememberedConnection(llmSettings, setActivationState, localGuide)
  const setXRStore = useCallback((store: XRStore) => {
    xrStore.current = store
  }, [])
  useEffect(wakeAudioOnFirstGesture, [])
  // The WebXR emulator that comes with localhost puts its button over the logo. June's tour has no logo there, and its own
  // controls where the button would go.
  useEffect(() => (tour ? undefined : moveXREmulatorButton()), [tour])

  // The demo is the demo whatever the last check said: a check run on a server that was then not
  // saved must not relabel scripted replies.
  const sessionState: ActivationState = llmSettings.llm_provider === 'script' ? 'demo-only' : activationState

  const agentConfig = useMemo(
    () => ({
      ...config,
      // Live LLM config resolved from runtime /config.json + user overrides.
      llm: {
        ...llmSettings,
        activation_state: sessionState
      },
      // Live voice config, same precedence as the LLM: an appliance pointed at
      // its HeadTTS sidecar gets phoneme-accurate lip-sync with no rebuild.
      tts: tour && ttsSettings.mode === 'browser' && !ttsSettings.voice
        ? { ...ttsSettings, voice: 'female', bayTour: llmSettings.llm_provider === 'script' } : ttsSettings,
      stt: sttSettings,
      autoSubmitEnabled: appState.autoSubmitEnabled,
      bargeInEnabled: appState.bargeInEnabled,
      vad: {
        ...config.vad,
        microphoneEnabled: appState.microphone
      }
    }),
    [tour, sessionState, appState.autoSubmitEnabled, appState.bargeInEnabled, appState.microphone, llmSettings, ttsSettings, sttSettings]
  )

  // The mic is asked for only when voice input is turned on. When it cannot be had, the setting goes off,
  // so the Mic button does not read on while nothing is listening, and a notice says why. Turning it on
  // again retries; after a .wasm that did not load, only a reload does.
  const stopListeningBecause = (problem: MicrophoneProblem) => {
    AppConfigState.set((prev) => ({ ...prev, microphone: false }))
    setMicProblem(problem)
  }
  const agent = useAgent(agentConfig, {
    onMicUnavailable: (error) => stopListeningBecause(microphoneProblem(error)),
    onSpeechRecognitionDenied: () => stopListeningBecause('speech-denied')
  })
  useEffect(() => {
    if (appState.microphone) setMicProblem(null)
  }, [appState.microphone])

  // In the apps the microphone turns on only once the person has allowed where its audio goes: their
  // server's transcription, or the system's speech recognition. iOS asks about its own recognizer with
  // its alert, so there the Mic turns on at once, with no sheet of ours first.
  const talk = useJuneTalk(
    localGuide && !appState.microphone && !showOnboarding && (activationState === 'chat-only' || activationState === 'memory-ready'),
    agent,
    sttSettings.pcm16 === true
  )
  const cancelTalk = talk?.cancel
  useEffect(() => {
    // Opening settings hides the tour controls. Never leave their microphone running.
    if (controlsOpen) cancelTalk?.()
  }, [controlsOpen, cancelTalk])
  const voiceBlocked = useVoiceBlocked(sttSettings.remote)
  const withVoiceConsent = useCallback(
    (turnOn: () => void) => {
      if (!consentApplies()) {
        turnOn()
        return
      }
      void askConsent(voiceDestination(sttSettings.remote), 'audio').then((allowed) => {
        if (allowed) turnOn()
      })
    },
    [sttSettings.remote]
  )
  // Withdrawn in Settings: the microphone goes off.
  useEffect(() => {
    if (voiceBlocked && appState.microphone) AppConfigState.set((prev) => ({ ...prev, microphone: false }))
  }, [voiceBlocked, appState.microphone])

  const handleAppStateChange = useCallback((newAppState: AppConfig) => {
    if (newAppState.microphone && !appState.microphone) {
      withVoiceConsent(() => AppConfigState.set((prev) => ({ ...prev, microphone: true })))
      return
    }
    AppConfigState.set(newAppState)
  }, [appState.microphone, withVoiceConsent])

  // The reply being reported. It stops being spoken while the sheet is open.
  const [reportingId, setReportingId] = useState<string | null>(null)
  const reporting = reportingId ? agent.services.conversation.actions.getMessagebyId(reportingId) : undefined
  const handleReport = useCallback(
    (message: ConversationMessage) => {
      agent.actions.stopSpeaking()
      setReportingId(message.id)
    },
    [agent.actions]
  )

  const modelAnswers = useModelAnswers()
  const [voiceStatus, setVoiceStatus] = useState<AvatarConversationStatus>('idle')
  const [voiceCaption, setVoiceCaption] = useState('')
  const [voiceAnalyser, setVoiceAnalyser] = useState<AnalyserNode | undefined>(undefined)
  // The microphone counts for as long as it is on, also when nobody speaks, since a phone that locks itself stops listening.
  useScreenAwake(appState.microphone || isAtWork(agent.state))

  /**
   * The conversation's declared state machine.
   *
   * The polling below is a SENSOR — it reads whether TTS is producing audio,
   * whether the LLM is in flight, whether a mic is open. It used to also be the
   * decision, via a priority cascade of booleans, which is how combinations that
   * should be impossible ("speaking" with no turn in flight, "thinking" forever
   * after an error) became reachable. The sensor now raises EVENTS and the
   * machine decides; illegal sequences are dropped and counted rather than
   * producing a wrong avatar state.
   */
  const machineRef = useRef(new ConversationMachine())
  const sensedRef = useRef(AT_REST)

  // TTS uses refs for frame-rate-sensitive state, so poll the small presentation
  // surface instead of forcing the render loop to become React stateful.
  useEffect(() => {
    const updateVoiceSurface = () => {
      const speechInfo = agent.services.tts.actions.getCurrentSpeechInfo()
      const isSpeaking = Boolean(speechInfo.text)

      // Edges, not levels: the machine wants "audio started", not "audio is on".
      const machine = machineRef.current
      const sensed = {
        listening: talk?.stage === 'recording' || agent.state.vadIsListening || agent.state.sttIsListening,
        thinking: agent.state.llmThinking,
        speaking: isSpeaking,
        queued: agent.services.tts.actions.getQueueStatus().isProcessing,
        turn: agent.services.llm.state._latest_interrupt
      }
      for (const event of turnEvents(sensedRef.current, sensed)) machine.send(event)
      sensedRef.current = sensed

      // `loading` is a model-download concern, not a conversational state, so it
      // sits outside the machine and simply outranks it in presentation.
      const nextStatus: AvatarConversationStatus = agent.state.llmLoading
        ? 'loading'
        : toDisplayStatus(machine.current)
      setVoiceStatus(nextStatus)
      // Share it with the avatar's dynamics engine, not just the status pill.
      setConversationStatus(nextStatus)
      setVoiceAnalyser(agent.services.tts.actions.getAnalyser())
      setVoiceCaption(nextStatus === 'speaking' ? speechInfo.text : nextStatus === 'listening' ? agent.state.currentTranscript : '')
    }
    updateVoiceSurface()
    const timer = window.setInterval(updateVoiceSurface, 100)
    return () => window.clearInterval(timer)
  }, [
    agent.services.llm.state._latest_interrupt,
    agent.services.tts.actions,
    agent.state.currentTranscript,
    agent.state.llmLoading,
    agent.state.llmThinking,
    agent.state.sttIsListening,
    agent.state.vadIsListening,
    talk?.stage
  ])

  useEffect(() => {
    if (!wasOnboarded()) {
      setShowOnboarding(true)
    }
  }, [])

  const lastReply = agent.state.messages.length
    ? agent.services.conversation.actions.getMessagebyId(agent.state.messages[agent.state.messages.length - 1])
    : null
  // In the tour the last reply stays on screen until there are new words to show.
  const keptReply = tour && !controlsOpen && lastReply && !lastReply.isUser && !lastReply.reported ? lastReply.text : ''
  const visitorSpeaks = voiceStatus === 'listening' && Boolean(voiceCaption)
  const inRow = useSharedRow(controlsOpen)
  const handleContinue = useCallback(() => {
    setShowOnboarding(false)
    // Closing the card must not undo a check: onboarding has its own Check connection button, and a
    // session it verified used to drop back to Unverified here.
    setActivationState((current) =>
      current === 'unverified' && llmSettings.llm_provider === 'script' ? 'demo-only' : current
    )
    rememberOnboarded()
  }, [llmSettings.llm_provider])

  return (
    <div className="app-container">
      <div className={dockTranscript && transcriptOpen && !controlsOpen
        ? 'viewport-container bay-transcript-open'
        : 'viewport-container'}>
        <Viewport3D
          talk={talk}
          sceneConfig={activeSceneConfig}
          visemeService={agent.services.visemes}
          emoteService={agent.services.emotes}
          animationService={agent.services.animations}
          ttsService={agent.services.tts}
          setXRStore={setXRStore}
          onSceneActionsReady={setSceneActions}
        />
        <AvatarStatusPill
          status={voiceStatus}
          analyser={voiceAnalyser}
          micError={!agent.state.sttAllowed ? 'Microphone access is unavailable' : null}
          showWaveform={!isMobile}
          style={controlsOpen ? { display: 'none' } : {
            bottom: 'calc(1.25rem + env(safe-area-inset-bottom))',
            // In one row with the message box, which is 25rem wide, the pill ends where the box begins and grows to the left.
            ...(inRow
              ? { left: 'auto', right: 'calc(50% + 13rem)', maxWidth: 'calc(50% - 23.5rem)' }
              : { left: 'calc(10rem + env(safe-area-inset-left))', maxWidth: 'calc(100% - 10rem - 1.25rem)' })
          }}
          // The pill and its Stop turn the same setting as the Mic button, so the button never reads
          // off while the microphone is open, or on after Stop.
          onPillClick={() =>
            withVoiceConsent(() => {
              AppConfigState.set((prev) => ({ ...prev, microphone: true }))
              agent.actions.toggleMicrophone(true)
              agent.actions.startVADListening()
            })
          }
          onStopClick={() => {
            talk?.cancel()
            AppConfigState.set((prev) => ({ ...prev, microphone: false }))
            agent.actions.stopSpeaking()
            agent.actions.stopVADListening()
            agent.actions.toggleMicrophone(false)
          }}
        />
        <AvatarCaptionOverlay
          characterName={tour ? 'June' : undefined}
          // The docked transcript of the tour shows what June says, so there the caption is the visitor's alone.
          visible={visitorSpeaks || !(dockTranscript && transcriptOpen)}
          text={voiceCaption || keptReply}
          speaker={visitorSpeaks ? 'user' : 'avatar'}
          // The caption stands above the message box, which goes down when the control bar closes, and above the line that
          // says who answers (see ChatInput). Beside the open chat history it keeps to the middle.
          style={{
            bottom: `calc(${controlsOpen ? (isMobile ? '17rem' : '13.25rem') : inRow ? '7rem' : '12rem'} + env(safe-area-inset-bottom))`,
            ...((controlsOpen || tour) && !isMobile ? { width: 'clamp(16rem, calc(100% - 37rem), 42rem)' } : {})
          }}
        />
        {tour ? !controlsOpen && <BayControls
          framing={framing}
          onFramingChange={setFraming}
          talk={talk}
          scripted={llmSettings.llm_provider === 'script'}
          talking={voiceStatus === 'speaking'}
          playback={tourPlayback(agent, lastReply,
            llmSettings.llm_provider === 'script' && agentConfig.tts.mode === 'browser' &&
            agentConfig.tts.bayTour === true && !appState.microphone && !showOnboarding && !reportingId
          )}
          ask={(question) => {
            agent.actions.submitMessage(question)
            agent.actions.setEmotion(question.includes('tape') ? 'happy' : 'alert')
          }} /> : <LogoOverlay />}
        <ChatOverlay config={appState} agent={agent} controlsOpen={controlsOpen} />
        <CrisisHelp />
        <ControlOverlay
          config={appState}
          handleAppStateChange={handleAppStateChange}
          agent={agent}
          xrStore={xrStore.current}
          sceneActions={sceneActions}
          activationState={activationState}
          controlsOpen={controlsOpen}
          onControlsOpenChange={setControlsOverride}
          onActivationStateChange={setActivationState}
        />
        <ChatPanel
          characterName={tour ? 'June' : undefined}
          startCollapsed={tour}
          dockAboveInput={dockTranscript}
          onVisibilityChange={setTranscriptOpen}
          messages={agent.state.messages.map((id) => 
            agent.services.conversation.actions.getMessagebyId(id)
          )}
          activationState={sessionState}
          onReport={handleReport}
        />
        <OnboardingOverlay
          isOpen={showOnboarding && !appState.microphone}
          onContinue={handleContinue}
          activationState={sessionState}
          llmProvider={llmSettings.llm_provider}
          llmTarget={connectionTargetFor(llmSettings)}
          onActivationStateChange={setActivationState}
        />
        {reporting && (
          <ReportSheet
            key={reporting.id}
            reply={reporting.text}
            destination={reportDestination(llmSettings)}
            serverTakesNoReports={llmSettings.llm_provider === 'ollama' || llmSettings.llm_provider === 'openai'}
            onHide={() => agent.services.conversation.actions.markReported(reporting.id)}
            onClose={() => setReportingId(null)}
          />
        )}
        <MicrophoneNotice problem={micProblem} onDismiss={() => setMicProblem(null)} />
        <ConsentSheet generatedNotice={modelAnswers} />
      </div>
    </div>
  )
}
