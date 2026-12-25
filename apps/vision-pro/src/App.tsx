import { SpatialGuide } from './SpatialGuide'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { ConversationMachine, toDisplayStatus } from '@ci-avatar/engine'

import {
  Viewport3D,
  AvatarCaptionOverlay,
  AvatarState,
  castVoice,
  characterFor,
  characterName,
  keepScene,
  openScene,
  tourPlayback,
  type SceneConfig,
  useJuneTalk,
  ChatOverlay,
  ChatPanel,
  LogoOverlay,
  ControlOverlay,
  OnboardingOverlay,
  ConsentSheet,
  CrisisHelp,
  SafetySheet,
  openSafety,
  ReplyAnnouncer,
  ReportSheet,
  appReportDestination,
  askConsent,
  useVoiceBlocked,
  voiceDestination,
  useAgent,
  useModelAnswers,
  useRememberedConnection,
  useResponsiveLayout,
  AppConfigState,
  LLMSettingsState,
  TTSSettingsState,
  STTSettingsState,
  setConversationStatus,
  AT_REST,
  turnEvents,
  wakeAudioOnFirstGesture,
  type AppConfig,
  defaultVadConfig,
  defaultTTSConfig,
  defaultSTTConfig,
  defaultLLMConfig,
  sceneInAddress,
  type SceneActions,
  type XRStore,
  type ActivationState,
  type ConversationStatus,
  type LLMConfig,
  type TTSConfig,
  type STTConfig,
  type ConversationMessage
} from '@ci-avatar/core'

const sceneConfig = sceneInAddress()

// Module-local: only `App` is imported from this file (see main.tsx).
const config = {
  vad: defaultVadConfig,
  tts: defaultTTSConfig,
  stt: defaultSTTConfig,
  llm: defaultLLMConfig
}

/** Where the Report control posts: the address the build names in REPORT_ENDPOINT (vite.config.ts). */
const reportTarget = appReportDestination(__REPORT_ENDPOINT__)

const ONBOARDED_KEY = 'ci_avatar_onboarded'

/**
 * The browser's storage, or nothing when there is none or it cannot be reached: in a document
 * sandboxed without allow-same-origin, or with site data blocked, merely reading `localStorage`
 * throws a SecurityError, and `typeof localStorage` does not protect against that.
 */
function storage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

/** Unreadable storage counts as not onboarded, so the overlay shows. */
function hasOnboarded(): boolean {
  try {
    return Boolean(storage()?.getItem(ONBOARDED_KEY))
  } catch {
    return false
  }
}

function markOnboarded(): void {
  try {
    storage()?.setItem(ONBOARDED_KEY, 'true')
  } catch {
    // Full or blocked storage: the overlay shows again next visit, which is harmless.
  }
}

export const App = () => {
  const [scene] = useState(openScene)
  useEffect(() => {
    if (scene) keepScene(scene.id)
  }, [scene])
  const tour = Boolean(scene?.guide)
  const [{ selectedModel }] = useSimpleStore(AvatarState) as [{ selectedModel: string }, unknown]
  const character = characterFor(selectedModel)
  const avatarName = character?.name ?? (tour ? characterName(selectedModel) : undefined)
  const [controlsOpen, setControlsOpen] = useState(!tour)
  const [chatOpen, setChatOpen] = useState(!tour)
  const [framing, setFraming] = useState<NonNullable<SceneConfig['bayFraming']>>('room')
  const activeSceneConfig = useMemo(
    () => (scene ? { ...sceneConfig, environment: scene.id, bayFraming: framing } : sceneConfig),
    [scene, framing]
  )
  useResponsiveLayout()
  useEffect(wakeAudioOnFirstGesture, [])

  const xrStore = useRef<XRStore | null>(null)
  const [appState, setAppState] = useSimpleStore(AppConfigState) as [AppConfig, (value: AppConfig) => void]
  // Runtime config resolved in main.tsx from /config.json, with user overrides on top.
  //
  // The casts match the AppConfigState line above: under this package's module
  // resolution `useSimpleStore` infers a union of value-and-setter rather than a
  // tuple, so every read of a field fails to typecheck. It is a pre-existing quirk
  // here (packages/core's own SettingsPanel hits it too), not a claim about the
  // runtime shape.
  const [llmSettings] = useSimpleStore(LLMSettingsState) as [LLMConfig, (v: LLMConfig) => void]
  const [ttsSettings] = useSimpleStore(TTSSettingsState) as [TTSConfig, (v: TTSConfig) => void]
  const [sttSettings] = useSimpleStore(STTSettingsState) as [STTConfig, (v: STTConfig) => void]
  const [sceneActions, setSceneActions] = useState<SceneActions | null>(null)
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [activationState, setActivationState] = useState<ActivationState>('unverified')
  // As in apps/web: no Check connection after a relaunch for the demo or a server checked before.
  const localGuide = tour && llmSettings.llm_provider === 'proxy' && llmSettings.proxy_url === '/api/chat' && sttSettings.remote
  useRememberedConnection(llmSettings, setActivationState, localGuide)
  const setXRStore = useCallback((store: XRStore) => {
    xrStore.current = store
  }, [])

  const agentConfig = useMemo(
    () => ({
      ...config,
      llm: {
        ...llmSettings,
        activation_state: activationState
      },
      tts: castVoice(ttsSettings, character, llmSettings.llm_provider === 'script' && !!character && character === characterFor(scene?.host)),
      stt: sttSettings,
      autoSubmitEnabled: appState.autoSubmitEnabled,
      bargeInEnabled: appState.bargeInEnabled,
      vad: {
        ...config.vad,
        microphoneEnabled: appState.microphone
      }
    }),
    [
      activationState,
      scene,
      character,
      appState.autoSubmitEnabled,
      appState.bargeInEnabled,
      appState.microphone,
      llmSettings,
      ttsSettings,
      sttSettings
    ]
  )

  // So the Mic button does not read on while nothing is listening. Turning it on again retries; after a
  // .wasm that did not load, only a reload does.
  const stopListening = () => AppConfigState.set((prev) => ({ ...prev, microphone: false }))
  const agent = useAgent(agentConfig, { onMicUnavailable: stopListening, onSpeechRecognitionDenied: stopListening })

  // In the app the microphone turns on only once the person has allowed where its audio goes, as in apps/web:
  // their server's transcription, or the system's speech recognition.
  const talk = useJuneTalk(
    localGuide && !appState.microphone && !showOnboarding && (activationState === 'chat-only' || activationState === 'memory-ready'),
    agent
  )
  const voiceBlocked = useVoiceBlocked(sttSettings.remote)
  const withVoiceConsent = useCallback(
    (turnOn: () => void) => {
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

  const handleAppStateChange = useCallback(
    (newAppState: AppConfig) => {
      if (newAppState.microphone && !appState.microphone) {
        withVoiceConsent(() => AppConfigState.set((prev) => ({ ...prev, microphone: true })))
        return
      }
      setAppState(newAppState)
    },
    [appState.microphone, setAppState, withVoiceConsent]
  )

  // The reply being reported. It stops being spoken while the sheet is open, as in apps/web.
  const [reportingId, setReportingId] = useState<string | null>(null)
  const reporting = reportingId ? agent.services.conversation.actions.getMessagebyId(reportingId) : undefined
  const handleReport = useCallback(
    (message: ConversationMessage) => {
      agent.actions.stopSpeaking()
      setReportingId(message.id)
    },
    [agent.actions]
  )
  // The demo's lines are written in advance. Only a model's replies are generated, so only those can be reported.
  const modelAnswers = useModelAnswers()

  const lastReply = agent.state.messages.length
    ? agent.services.conversation.actions.getMessagebyId(agent.state.messages[agent.state.messages.length - 1])
    : null

  /**
   * The conversation's declared state machine — see apps/web for the rationale.
   * Without it this app never told the avatar what the conversation was doing, so
   * every conversation-state behaviour in the dynamics engine (the listening lean,
   * the thinking gaze aversion) sat inert on the surface where presence matters most.
   */
  const machineRef = useRef(new ConversationMachine())
  const sensedRef = useRef(AT_REST)

  useEffect(() => {
    const tick = () => {
      const machine = machineRef.current
      const sensed = {
        listening: talk?.stage === 'recording' || agent.state.vadIsListening || agent.state.sttIsListening,
        thinking: agent.state.llmThinking,
        speaking: Boolean(agent.services.tts.actions.getCurrentSpeechInfo().text),
        queued: agent.services.tts.actions.getQueueStatus().isProcessing,
        turn: agent.services.llm.state._latest_interrupt
      }
      for (const event of turnEvents(sensedRef.current, sensed)) machine.send(event)
      sensedRef.current = sensed

      const status: ConversationStatus = agent.state.llmLoading
        ? 'loading'
        : toDisplayStatus(machineRef.current.current)
      setConversationStatus(status)
    }
    tick()
    const timer = window.setInterval(tick, 100)
    return () => window.clearInterval(timer)
  }, [
    agent.services.llm.state._latest_interrupt,
    agent.services.tts.actions,
    agent.state.llmLoading,
    agent.state.llmThinking,
    agent.state.sttIsListening,
    agent.state.vadIsListening,
    talk?.stage
  ])

  useEffect(() => {
    if (!hasOnboarded()) {
      setShowOnboarding(true)
    }
  }, [])

  const handleContinue = useCallback(() => {
    setActivationState((current) =>
      current === 'unverified' && llmSettings.llm_provider === 'script' ? 'demo-only' : current
    )
    setShowOnboarding(false)
    markOnboarded()
  }, [llmSettings.llm_provider])

  const guideVisible = tour && !controlsOpen && !showOnboarding && !reporting

  // Keep absolutely positioned panels on the page. Wrapping them in separate WebSpatial layers clips them to zero height.
  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-900 to-black text-white">
      {/* The message box stands above the control bar while that is open (globals.css). */}
      <div className={`viewport-container relative h-screen w-full${controlsOpen ? ' controls-open' : ''}`}>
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
        {scene && guideVisible && <SpatialGuide
          scene={scene}
          host={avatarName ?? 'Your guide'}
          playback={tourPlayback(agent, lastReply, agentConfig.tts.recordings && !appState.microphone ? character : undefined)}
          talk={talk}
          scripted={!modelAnswers}
          framing={framing}
          changeView={setFraming}
          ask={agent.actions.submitMessage}
        />}
        {guideVisible && !chatOpen && lastReply && !lastReply.isUser && !lastReply.reported && lastReply.by === characterName(selectedModel) && (
          <div aria-hidden>
            <AvatarCaptionOverlay characterName={avatarName} text={lastReply.text} style={{
              bottom: 'calc(14rem + env(safe-area-inset-bottom))', fontSize: '1.12rem', width: 'min(42rem, 78%)', background: '#051e26ed'
            }}/>
          </div>
        )}
        {!tour && <LogoOverlay />}
        <ChatOverlay config={appState} agent={agent} />
        <CrisisHelp onAllNumbers={openSafety} />
        <ControlOverlay
          config={appState}
          handleAppStateChange={handleAppStateChange}
          agent={agent}
          xrStore={xrStore.current}
          sceneActions={sceneActions}
          controlsOpen={controlsOpen}
          onControlsOpenChange={setControlsOpen}
          activationState={activationState}
          onActivationStateChange={setActivationState}
        />
        <ChatPanel
          startCollapsed={tour}
          onVisibilityChange={setChatOpen}
          characterName={avatarName}
          messages={agent.state.messages.map((id) =>
            agent.services.conversation.actions.getMessagebyId(id)
          )}
          activationState={activationState}
          onReport={modelAnswers ? handleReport : undefined}
        />
        <OnboardingOverlay
          isOpen={showOnboarding && !appState.microphone}
          onContinue={handleContinue}
          activationState={activationState}
          llmProvider={llmSettings.llm_provider}
          onActivationStateChange={setActivationState}
        />
        {reporting && (
          <ReportSheet
            key={reporting.id}
            reply={reporting.text}
            destination={reportTarget}
            onHide={() => agent.services.conversation.actions.markReported(reporting.id)}
            onClose={() => setReportingId(null)}
          />
        )}
        {/* After the report, so that the numbers to call lie over it. */}
        <SafetySheet characterName={avatarName} scripted={!modelAnswers} />
        <ConsentSheet generatedNotice={modelAnswers} />
      </div>
    </div>
  )
}
