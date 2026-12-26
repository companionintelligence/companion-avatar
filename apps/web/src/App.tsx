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
  StageState,
  direct,
  tourPlayback,
  useJuneTalk,
  AvatarCaptionOverlay,
  AvatarStatusPill,
  ChatOverlay,
  ChatPanel,
  ReplyAnnouncer,
  LogoOverlay,
  ControlOverlay,
  OnboardingOverlay,
  MicrophoneNotice,
  SafetySheet,
  openSafety,
  microphoneProblem,
  type MicrophoneProblem,
  connectionTargetFor,
  isAtWork,
  useAgent,
  useRememberedConnection,
  useResponsiveLayout,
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
  pinched,
  reportDestination,
  ReportSheet,
  type ConversationMessage
} from '@ci-avatar/core'

import { chatHidesFace } from './lib/chatHidesFace'
import { rememberOnboarded, wasOnboarded } from './lib/onboardingFlag'
import { moveXREmulatorButton } from './moveXREmulatorButton'

/** Whether an open chat would lie across the avatar's face, as it does beside a phone's keyboard. */
const isLow = () => {
  const root = document.documentElement
  const view = window.visualViewport
  return chatHidesFace({
    width: root.clientWidth,
    // An iPhone's keyboard lies over the window, and what can be seen gets lower. So it does while somebody zooms in.
    height: view ? view.height * pinched(view) : root.clientHeight,
    clock: parseFloat(getComputedStyle(root).getPropertyValue('--clock')) || 0
  })
}
/** As the style sheets see it. */
const isUpright = () => window.matchMedia('(orientation: portrait)').matches

// Module-local: only `App` is imported from this file (see main.tsx).
const config = {
  vad: defaultVadConfig,
  stt: defaultSTTConfig,
  llm: defaultLLMConfig
}

export const App = () => {
  const { isMobile } = useResponsiveLayout()

  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [portrait, setPortrait] = useState(isUpright)
  const [low, setLow] = useState(isLow)
  useEffect(() => {
    const resize = () => {
      setPortrait(isUpright())
      setLow(isLow())
    }
    window.addEventListener('resize', resize)
    // An iPhone's keyboard changes this one alone.
    window.visualViewport?.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      window.visualViewport?.removeEventListener('resize', resize)
    }
  }, [])

  const [scene] = useState(openScene)
  useEffect(() => {
    if (scene) keepScene(scene.id)
  }, [scene])
  // What the tab, a bookmark and a screen reader call the page. The usual scene goes by the name of the app.
  const named = scene && ![sceneConfig.environment, 'none'].includes(scene.id)
  const pageName = named ? `${scene.label} · Companion Avatar` : 'Companion Avatar'
  useEffect(() => {
    document.title = pageName
  }, [pageName])
  const [framing, setFraming] = useState<NonNullable<SceneConfig['bayFraming']>>('room')
  const activeSceneConfig = useMemo(
    () => (scene ? { ...sceneConfig, environment: scene.id, bayFraming: framing } : sceneConfig),
    [scene, framing]
  )
  // A scene with a host has a script, a console and a sound of its own.
  const tour = Boolean(scene?.guide)
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  const character = characterFor(selectedModel)
  const avatarName = characterName(selectedModel)
  const [moveOpen, setMoveOpen] = useState(false)
  const [{ open: galleryOpen }] = useSimpleStore(GalleryState)
  // In augmented reality the avatar stands in the visitor's own room, and nothing of the scene is there.
  const [room] = useSimpleStore(RealRoomState) as [RealRoomStatus, unknown]
  const inRoom = room.state !== 'off'
  // A host's console has the top of the page, so on a phone the chat stands on the message box.
  const dockTranscript = tour && isMobile && portrait && !galleryOpen
  const xrStore = useRef<XRStore | null>(null)
  const appState = useAppConfig()
  // Phones start with the controls collapsed, so the voice status pill has room beside the Controls toggle. The
  // open control bar covers that corner at every width, so the pill hides while the bar is open. Once the user
  // toggles the bar, their choice wins over the default.
  const [controlsOverride, setControlsOverride] = useState<boolean | null>(null)
  const controlsOpen = controlsOverride ?? (!isMobile && !tour)
  // The strip of moves and the control bar have the same place on the page.
  const openControls = (open: boolean) => {
    setControlsOverride(open)
    if (open) setMoveOpen(false)
  }
  const openMoves = (open: boolean) => {
    setMoveOpen(open)
    if (open) setControlsOverride(false)
  }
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
  // Only the private museum server opts in. Verify its actual route before enabling questions.
  const museumGuide = Boolean(scene?.id.startsWith('museum-')) &&
    typeof document !== 'undefined' && !!document.querySelector('meta[name="avatar-live-museum"]')
  useRememberedConnection(llmSettings, setActivationState, localGuide || museumGuide)
  const setXRStore = useCallback((store: XRStore) => {
    xrStore.current = store
  }, [])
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

  // In WKWebView even an empty utterance can block the UI while iOS starts
  // its speech service. Recorded tours only need Web Audio. Arm device speech
  // on the next gesture if the visitor switches to a synthesized voice.
  const browserVoice = location.protocol !== 'capacitor:' ||
    (agentConfig.tts.mode === 'browser' && !agentConfig.tts.recordings)
  useEffect(() => wakeAudioOnFirstGesture({ browserVoice }), [browserVoice])

  // The mic is asked for only when voice input is turned on. When it cannot be had, the setting goes off,
  // so the Mic button does not read on while nothing is listening, and a notice says why. Turning it on
  // again retries; after a .wasm that did not load, only a reload does.
  const stopListeningBecause = (problem: MicrophoneProblem) => {
    AppConfigState.set((prev) => ({ ...prev, microphone: false }))
    setMicProblem(problem)
  }
  const agent = useAgent(agentConfig, {
    onMicUnavailable: (error) => stopListeningBecause(microphoneProblem(error)),
    onSpeechRecognitionDenied: stopListeningBecause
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

  /** Silences the avatar. On a tour it stops the tour too, or the next thing would bring the next words. */
  const stopAvatar = useCallback(() => {
    if (StageState.get().busy) direct({ do: 'stop' })
    agent.actions.stopSpeaking()
  }, [agent.actions])

  // The reply being reported. It stops being spoken while the sheet is open.
  const [reportingId, setReportingId] = useState<string | null>(null)
  const reporting = reportingId ? agent.services.conversation.actions.getMessagebyId(reportingId) : undefined
  const handleReport = useCallback(
    (message: ConversationMessage) => {
      stopAvatar()
      setReportingId(message.id)
    },
    [stopAvatar]
  )

  const modelAnswers = useModelAnswers()
  const [voiceStatus, setVoiceStatus] = useState<AvatarConversationStatus>('idle')
  const [voiceCaption, setVoiceCaption] = useState('')
  const [voiceAnalyser, setVoiceAnalyser] = useState<AnalyserNode | undefined>(undefined)
  // The microphone counts for as long as it is on, also when nobody speaks, since a phone that locks itself stops listening.
  useScreenAwake(appState.microphone || isAtWork(agent.state))

  const lastReply = agent.state.messages.length
    ? agent.services.conversation.actions.getMessagebyId(agent.state.messages[agent.state.messages.length - 1])
    : null
  // Its words go from the picture when another avatar takes over. The chat still has them.
  const standing = tour && lastReply && !lastReply.isUser && !lastReply.reported && lastReply.by === avatarName ? lastReply.text : ''

  /**
   * The conversation's declared state machine.
   *
   * The polling below is a SENSOR — it reads whether TTS is producing audio,
   * whether the LLM is in flight, whether a mic is open. `turnEvents` makes
   * EVENTS of that and the machine decides.
   */
  const machineRef = useRef(new ConversationMachine())
  const sensedRef = useRef(AT_REST)

  // TTS uses refs for frame-rate-sensitive state, so poll the small presentation
  // surface instead of forcing the render loop to become React stateful.
  useEffect(() => {
    const updateVoiceSurface = () => {
      const speechInfo = agent.services.tts.actions.getCurrentSpeechInfo()

      // Edges, not levels: the machine wants "audio started", not "audio is on".
      const machine = machineRef.current
      const sensed = {
        listening: talk?.stage === 'recording' || agent.state.vadIsListening || agent.state.sttIsListening,
        thinking: agent.state.llmThinking,
        speaking: Boolean(speechInfo.text),
        queued: agent.services.tts.actions.getQueueStatus().isProcessing,
        turn: agent.services.llm.state._latest_interrupt
      }
      for (const event of turnEvents(sensedRef.current, sensed)) machine.send(event)
      sensedRef.current = sensed

      // `loading` is a model-download concern, not a conversational state, so it
      // sits outside the machine and simply outranks it in presentation.
      const status = agent.state.llmLoading ? 'loading' : toDisplayStatus(machine.current)
      setVoiceStatus(status)
      setConversationStatus(status)
      setVoiceAnalyser(agent.services.tts.actions.getAnalyser())
      // In a silence between two sentences the last one stays.
      setVoiceCaption((shown) =>
        status === 'speaking' ? speechInfo.text || shown : status === 'listening' ? agent.state.currentTranscript : ''
      )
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

  const visitorSpeaks = voiceStatus === 'listening' && Boolean(voiceCaption)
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
      {/* From the top left to the bottom right, which is the way the Tab key goes. Where everything stands on each page is
          in the core's globals.css. */}
      <main className={controlsOpen ? 'viewport-container controls-open' : 'viewport-container'}>
        <h1 className="visually-hidden">{pageName}</h1>
        <ReplyAnnouncer characterName={avatarName} conversation={agent.services.conversation.state} />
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
        {scene && tour ? !controlsOpen && <SceneConsole
          scene={scene}
          host={avatarName ?? 'Your guide'}
          framing={framing}
          onFramingChange={setFraming}
          talk={talk}
          scripted={llmSettings.llm_provider === 'script'}
          talking={voiceStatus === 'speaking'}
          playback={tourPlayback(
            { state: agent.state, actions: { ...agent.actions, stopSpeaking: stopAvatar } },
            lastReply,
            agentConfig.tts.recordings && !appState.microphone && !showOnboarding && !reportingId ? character : undefined
          )}
          ask={agent.actions.submitMessage} /> : <LogoOverlay />}
        <div className="transcript">
          <ChatPanel
            characterName={avatarName}
            startCollapsed={tour}
            // Beside a gallery or a keyboard the chat would cover the avatar.
            makeRoom={galleryOpen}
            low={low}
            dockAboveInput={dockTranscript}
            onVisibilityChange={setTranscriptOpen}
            messages={agent.state.messages.map((id) => 
              agent.services.conversation.actions.getMessagebyId(id)
            )}
            activationState={sessionState}
            onReport={handleReport}
          />
        </div>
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
            onControlsOpenChange={openControls}
            onActivationStateChange={setActivationState}
          />
        </div>
        <AvatarStatusPill
          status={voiceStatus}
          analyser={voiceAnalyser}
          // The notice says why. The recognizer also rests while the avatar speaks and may not be interrupted.
          micError={micProblem && 'Voice input is off'}
          showWaveform={!isMobile}
          style={controlsOpen ? { display: 'none' } : {
            left: 'var(--pill-left)',
            right: 'var(--pill-right)',
            bottom: 'var(--pill-bottom)',
            maxWidth: 'var(--pill-width)'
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
            stopAvatar()
            agent.actions.stopVADListening()
            agent.actions.toggleMicrophone(false)
          }}
        />
        <div className="captions" aria-hidden>
          <AvatarCaptionOverlay
            characterName={avatarName}
            // A phone has room for the chat or the caption, and both say the same. What the visitor is just saying is only here.
            visible={visitorSpeaks || !(isMobile && transcriptOpen && !galleryOpen)}
            text={voiceCaption || (controlsOpen ? '' : standing)}
            speaker={visitorSpeaks ? 'user' : 'avatar'}
            style={{ bottom: 'var(--caption-bottom)', width: 'var(--caption-width)', boxSizing: 'border-box' }}
          />
        </div>
        {!(isMobile && controlsOpen) && (
          <MovePanel
            name={avatarName}
            stage={inRoom ? room.stage : sceneFor(scene?.id).stage}
            open={moveOpen}
            onOpenChange={openMoves}
          />
        )}
        {!(isMobile && controlsOpen) && <GalleryButton />}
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
        <CrisisHelp onAllNumbers={openSafety} />
        <SafetySheet characterName={avatarName} scripted={!modelAnswers} />
        <ConsentSheet generatedNotice={modelAnswers} />
      </main>
      <Gallery
        duet
        name={avatarName}
        scene={sceneFor(scene?.id)}
        scripted={llmSettings.llm_provider === 'script'}
        voice={agentConfig.tts}
        agent={agent}
      />
    </div>
  )
}
