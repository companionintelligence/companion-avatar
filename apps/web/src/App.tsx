import { SceneConsole } from './SceneConsole'
import type { XRStore } from '@react-three/xr'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { ConversationMachine, toDisplayStatus } from '@ci-avatar/engine'

import {
  Viewport3D,
  keepScene,
  openScene,
  sceneFor,
  AvatarState,
  castVoice,
  characterFor,
  characterName,
  MovePanel,
  Gallery,
  GalleryButton,
  GalleryState,
  RealRoomState,
  type RealRoomStatus,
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
  useAgent,
  useRememberedConnection,
  useResponsiveLayout,
  AppConfigState,
  type AppConfig,
  defaultVadConfig,
  defaultSTTConfig,
  defaultLLMConfig,
  LLMSettingsState,
  STTSettingsState,
  TTSSettingsState,
  sceneConfig,
  useHasWebGPU,
  type SceneActions,
  type SceneConfig,
  type ActivationState,
  setConversationStatus,
  type AvatarConversationStatus,
  askConsent,
  consentApplies,
  ConsentSheet,
  useVoiceBlocked,
  voiceDestination,
  reportDestination,
  ReportSheet,
  type ConversationMessage
} from '@ci-avatar/core'

import { rememberOnboarded, wasOnboarded } from './lib/onboardingFlag'

// Module-local: only `App` is imported from this file (see main.tsx).
const config = {
  vad: defaultVadConfig,
  stt: defaultSTTConfig,
  llm: defaultLLMConfig
}

export const App = () => {
  const { isMobile } = useResponsiveLayout()
  // So narrow that the gallery's button stands above the Move button.
  const { isMobile: isNarrow } = useResponsiveLayout(560)

  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [portraitHeight, setPortraitHeight] = useState(() => window.innerHeight >= 640)
  useEffect(() => {
    const resize = () => setPortraitHeight(window.innerHeight >= 640)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  const [scene] = useState(openScene)
  useEffect(() => {
    if (scene) keepScene(scene.id)
  }, [scene])
  const [framing, setFraming] = useState<NonNullable<SceneConfig['bayFraming']>>('room')
  const activeSceneConfig = useMemo(
    () => (scene ? { ...sceneConfig, environment: scene.id, bayFraming: framing } : sceneConfig),
    [scene, framing]
  )
  // A scene with a host has a script, a console and a sound of its own.
  const tour = Boolean(scene?.guide)
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  const character = characterFor(selectedModel)
  const avatarName = character?.name ?? (tour ? characterName(selectedModel) : undefined)
  const [moveOpen, setMoveOpen] = useState(false)
  const [{ open: galleryOpen }] = useSimpleStore(GalleryState)
  // In augmented reality the avatar stands in the visitor's own room, and nothing of the scene is there.
  const [room] = useSimpleStore(RealRoomState) as [RealRoomStatus, unknown]
  const inRoom = room.state !== 'off'
  // The gallery takes the transcript's place on a phone, so the caption shows what is said.
  const dockTranscript = tour && isMobile && portraitHeight && !galleryOpen
  const xrStore = useRef<XRStore | null>(null)
  const [appState, setAppState] = useSimpleStore(AppConfigState)
  // Phones start with the controls collapsed, so the voice status pill has room beside the Controls toggle. The
  // open control bar covers that corner at every width, so the pill hides while the bar is open. Once the user
  // toggles the bar, their choice wins over the default.
  const [controlsOverride, setControlsOverride] = useState<boolean | null>(null)
  const controlsOpen = controlsOverride ?? (!isMobile && !tour)
  // A phone's gallery takes the place of the controls. When it closes, its own button is there to go back to.
  // Over the camera there is room only for the message box and the Move strip.
  useEffect(() => {
    if ((galleryOpen || inRoom) && isMobile) setControlsOverride(false)
  }, [galleryOpen, inRoom, isMobile])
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
      // A host's own scene is the one place where all they can say in the demo is recorded.
      tts: castVoice(ttsSettings, character, llmSettings.llm_provider === 'script' && !!character && character === characterFor(scene?.host)),
      stt: sttSettings,
      autoSubmitEnabled: appState.autoSubmitEnabled,
      bargeInEnabled: appState.bargeInEnabled,
      vad: {
        ...config.vad,
        microphoneEnabled: appState.microphone
      }
    }),
    [scene, character, sessionState, appState.autoSubmitEnabled, appState.bargeInEnabled, appState.microphone, llmSettings, ttsSettings, sttSettings]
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
    setAppState(newAppState)
  }, [appState.microphone, setAppState, withVoiceConsent])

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

  const hasWebGPU = useHasWebGPU()
  const webGPUEnabled = appState.webGPUEnabled && hasWebGPU
  const [voiceStatus, setVoiceStatus] = useState<AvatarConversationStatus>('idle')
  const [voiceCaption, setVoiceCaption] = useState('')
  const [voiceAnalyser, setVoiceAnalyser] = useState<AnalyserNode | undefined>(undefined)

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
  const sensedRef = useRef({ speaking: false, thinking: false, listening: false })

  // TTS uses refs for frame-rate-sensitive state, so poll the small presentation
  // surface instead of forcing the render loop to become React stateful.
  useEffect(() => {
    const updateVoiceSurface = () => {
      const speechInfo = agent.services.tts.actions.getCurrentSpeechInfo()
      const isSpeaking = Boolean(speechInfo.text)
      const isThinking = agent.state.llmThinking
      const isListening = talk?.stage === 'recording' || agent.state.vadIsListening || agent.state.sttIsListening

      // Edges, not levels: the machine wants "audio started", not "audio is on".
      const machine = machineRef.current
      const was = sensedRef.current
      if (isListening && !was.listening) machine.send('MIC_OPENED')
      if (isThinking && !was.thinking) machine.send('USER_SUBMITTED')
      if (isSpeaking && !was.speaking) {
        // A quick scripted turn can finish generating between two samples.
        if (machine.current === 'idle' || machine.current === 'listening') machine.send('USER_SUBMITTED')
        machine.send('AUDIO_STARTED')
      }
      if (!isSpeaking && was.speaking) machine.send('AUDIO_ENDED')
      if (!isThinking && !isSpeaking && machine.current === 'thinking') {
        // Text-only replies and unavailable system voices can finish with no playback edge.
        const queue = agent.services.tts.actions.getQueueStatus()
        if (!queue.isProcessing && !queue.queueLength) machine.send('AUDIO_ENDED')
      }
      if (!isListening && was.listening && !isThinking && !isSpeaking) machine.send('MIC_CLOSED')
      sensedRef.current = { speaking: isSpeaking, thinking: isThinking, listening: isListening }

      // `loading` is a model-download concern, not a conversational state, so it
      // sits outside the machine and simply outranks it in presentation.
      const nextStatus: AvatarConversationStatus = agent.state.llmLoading
        ? 'loading'
        : toDisplayStatus(machine.current)
      setVoiceStatus(nextStatus)
      // Share it with the avatar's dynamics engine, not just the status pill.
      setConversationStatus(nextStatus)
      setVoiceAnalyser(agent.services.tts.actions.getAnalyser())
      setVoiceCaption(isSpeaking ? speechInfo.text : agent.state.currentTranscript)
    }
    updateVoiceSurface()
    const timer = window.setInterval(updateVoiceSurface, 100)
    return () => window.clearInterval(timer)
  }, [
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
    <div className={galleryOpen ? 'app-container with-gallery' : 'app-container'}>
      <div className={dockTranscript && transcriptOpen && !controlsOpen && !moveOpen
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
          webGPUEnabled={webGPUEnabled}
        />
        <AvatarStatusPill
          status={voiceStatus}
          analyser={voiceAnalyser}
          micError={!agent.state.sttAllowed ? 'Microphone access is unavailable' : null}
          showWaveform={!isMobile}
          // Between the Controls and Move buttons, or above a phone's gallery.
          style={controlsOpen ? { display: 'none' } : {
            left: `calc(${isMobile ? '8.25rem' : '10rem'} + env(safe-area-inset-left))`,
            bottom: 'max(var(--gallery-sheet, 0px) + 0.75rem, 1.25rem + env(safe-area-inset-bottom))',
            maxWidth: `calc(100% - ${isMobile ? '12.75rem' : '19rem'} - env(safe-area-inset-left) - env(safe-area-inset-right))`,
            boxSizing: 'border-box'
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
          characterName={avatarName}
          visible={voiceStatus === 'listening' || (!(dockTranscript && transcriptOpen) && (voiceStatus === 'speaking' || Boolean(tour && lastReply && !lastReply.isUser && !lastReply.reported && !controlsOpen)))}
          text={voiceStatus === 'listening' || voiceStatus === 'speaking' ? voiceCaption : tour && !lastReply?.reported ? lastReply?.text ?? '' : ''}
          speaker={voiceStatus === 'listening' ? 'user' : 'avatar'}
          // Night Shift keeps the chat field visible even when the control bar is closed.
          // Reserve the field's height for longer replies as well as single lines.
          // A phone's gallery covers the field and more. The pill goes above it, and the caption above the pill.
          style={{
            bottom: `max(var(--gallery-sheet, 0px) + 4.25rem, var(--gallery-caption, ${
              controlsOpen || tour ? (isMobile ? '14.25rem' : '11.25rem') : '5.5rem'
            }) + env(safe-area-inset-bottom))`,
            ...((controlsOpen || tour) && !isMobile ? { width: 'clamp(16rem, calc(100% - 37rem), 42rem)' } : {}),
            // Without a tour it can be as high as the gallery's button, and keeps to the left of it.
            ...(isNarrow && !controlsOpen && !tour && !galleryOpen
              ? { left: 'calc(50% - 2.5rem)', width: 'calc(100% - 7rem)' }
              : {})
          }}
        />
        {scene && tour ? !controlsOpen && <SceneConsole
          scene={scene}
          host={avatarName ?? 'Your guide'}
          framing={framing}
          onFramingChange={setFraming}
          talk={talk}
          scripted={llmSettings.llm_provider === 'script'}
          talking={voiceStatus === 'speaking'}
          playback={tourPlayback(agent, lastReply,
            agentConfig.tts.recordings && !appState.microphone && !showOnboarding && !reportingId ? character : undefined
          )}
          ask={agent.actions.submitMessage} /> : <LogoOverlay />}
        {!controlsOpen && (
          <MovePanel
            name={avatarName}
            stage={inRoom ? room.stage : sceneFor(scene?.id).stage}
            open={moveOpen}
            onOpenChange={setMoveOpen}
          />
        )}
        {!(isMobile && controlsOpen) && <GalleryButton />}
        <div className="composer">
          <ChatOverlay config={appState} agent={agent} />
        </div>
        <div className="controls">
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
        </div>
        <div className="transcript">
          <ChatPanel
            // Beside a gallery the chat would cover the avatar. It starts closed there, and a press opens it.
            key={String(galleryOpen && !isMobile)}
            characterName={avatarName}
            startCollapsed={tour || galleryOpen}
            dockAboveInput={dockTranscript}
            onVisibilityChange={setTranscriptOpen}
            messages={agent.state.messages.map((id) => 
              agent.services.conversation.actions.getMessagebyId(id)
            )}
            activationState={sessionState}
            onReport={handleReport}
          />
        </div>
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
        <ConsentSheet />
      </div>
      <Gallery
        name={avatarName}
        scene={sceneFor(scene?.id)}
        scripted={llmSettings.llm_provider === 'script'}
        voice={agentConfig.tts}
        agent={agent}
      />
    </div>
  )
}
