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
  ReportSheet,
  appReportDestination,
  askConsent,
  useVoiceBlocked,
  voiceDestination,
  useAgent,
  useRememberedConnection,
  useResponsiveLayout,
  AppConfigState,
  LLMSettingsState,
  TTSSettingsState,
  STTSettingsState,
  setConversationStatus,
  type AppConfig,
  defaultVadConfig,
  defaultTTSConfig,
  defaultSTTConfig,
  defaultLLMConfig,
  sceneConfig,
  useHasWebGPU,
  detectSurfaceSync,
  presetFor,
  type SceneActions,
  type XRStore,
  type ActivationState,
  type ConversationStatus,
  type LLMConfig,
  type TTSConfig,
  type STTConfig,
  type ConversationMessage
} from '@ci-avatar/core'

// Surface-aware render budget: on the WebSpatial Vision Pro container the UA matches
// `visionOS|WebSpatial`, so this resolves to the vision-pro preset (DPR 1, foveation).
// The same build falls back to desktop/mobile presets elsewhere.
const surface = detectSurfaceSync()
const renderPreset = presetFor(surface)
const isSpatial = surface === 'vision-pro'

// Module-local: only `App` is imported from this file (see main.tsx).
const config = {
  vad: defaultVadConfig,
  tts: defaultTTSConfig,
  stt: defaultSTTConfig,
  llm: defaultLLMConfig
}

/**
 * Depth, in points, at which a 2D panel floats in front of the volume's back plane.
 *
 * On visionOS a plain overlay composites INTO the same plane as the avatar, so the
 * chat sat on the avatar's face like a sticker. `enable-xr` promotes an element to
 * its own spatial layer and `--xr-back` sets how far back it sits, which is what
 * turns overlays into panels you can look past. Off-device the attribute is inert
 * and the CSS variable is unused, so the browser build is unchanged.
 */
const PANEL_DEPTH = { chat: 24, controls: 40, logo: 8, sheet: 56 } as const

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

  const agent = useAgent(agentConfig, {
    // So the Mic button does not read on while nothing is listening. Turning it on again retries; after a
    // .wasm that did not load, only a reload does.
    onMicUnavailable: () => AppConfigState.set((prev) => ({ ...prev, microphone: false }))
  })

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
  const repliesAreGenerated = llmSettings.llm_provider !== 'script'

  const hasWebGPU = useHasWebGPU()
  // Honor the platform preset: some surfaces (e.g. Quest browser) have immature WebGPU,
  // so preferWebGPU gates the user toggle rather than forcing it everywhere.
  const webGPUEnabled = appState.webGPUEnabled && hasWebGPU && renderPreset.preferWebGPU

  /**
   * The conversation's declared state machine — see apps/web for the rationale.
   * Without it this app never told the avatar what the conversation was doing, so
   * every conversation-state behaviour in the dynamics engine (the listening lean,
   * the thinking gaze aversion) sat inert on the surface where presence matters most.
   */
  const machineRef = useRef(new ConversationMachine())
  const sensedRef = useRef({ speaking: false, thinking: false, listening: false })

  useEffect(() => {
    const tick = () => {
      const speechInfo = agent.services.tts.actions.getCurrentSpeechInfo()
      const isSpeaking = Boolean(speechInfo.text)
      const isThinking = agent.state.llmThinking
      const isListening = talk?.stage === 'recording' || agent.state.vadIsListening || agent.state.sttIsListening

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

      const status: ConversationStatus = agent.state.llmLoading
        ? 'loading'
        : toDisplayStatus(machine.current)
      setConversationStatus(status)
    }
    tick()
    const timer = window.setInterval(tick, 100)
    return () => window.clearInterval(timer)
  }, [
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

  const lastReply = agent.state.messages.length
    ? agent.services.conversation.actions.getMessagebyId(agent.state.messages[agent.state.messages.length - 1])
    : null
  const guideVisible = tour && !controlsOpen && !showOnboarding && !reporting
  // Bay 07 uses absolutely positioned panels. An independent WebSpatial layer
  // would have zero height and clip the Chat and Controls buttons in visionOS.
  const spatial = (depth: number) =>
    isSpatial && !tour
      ? ({ 'enable-xr': true, style: { ['--xr-back' as string]: depth } } as Record<string, unknown>)
      : {}

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-900 to-black text-white">
      <div className="relative h-screen w-full">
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
        {scene && guideVisible && <SpatialGuide
          scene={scene}
          host={avatarName ?? 'Your guide'}
          playback={tourPlayback(agent, lastReply, agentConfig.tts.recordings && !appState.microphone ? character : undefined)}
          talk={talk}
          scripted={!repliesAreGenerated}
          framing={framing}
          changeView={setFraming}
          ask={agent.actions.submitMessage}
        />}
        {guideVisible && !chatOpen && lastReply && !lastReply.isUser && !lastReply.reported && (
          <AvatarCaptionOverlay characterName={avatarName} text={lastReply.text} style={{
            bottom: 'calc(14rem + env(safe-area-inset-bottom))', fontSize: '1.12rem', width: 'min(42rem, 78%)', background: '#051e26ed'
          }}/>
        )}
        {!tour && <div {...spatial(PANEL_DEPTH.logo)}><LogoOverlay /></div>}
        <ChatOverlay config={appState} agent={agent} />
        <div {...spatial(PANEL_DEPTH.controls)}>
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
        </div>
        <div {...spatial(PANEL_DEPTH.chat)}>
          <ChatPanel
            startCollapsed={tour}
            onVisibilityChange={setChatOpen}
            characterName={avatarName}
            messages={agent.state.messages.map((id) =>
              agent.services.conversation.actions.getMessagebyId(id)
            )}
            activationState={activationState}
            onReport={repliesAreGenerated ? handleReport : undefined}
          />
        </div>
        <OnboardingOverlay
          isOpen={showOnboarding && !appState.microphone}
          onContinue={handleContinue}
          activationState={activationState}
          llmProvider={llmSettings.llm_provider}
          onActivationStateChange={setActivationState}
        />
        <div {...spatial(PANEL_DEPTH.sheet)}>
          <ConsentSheet generatedNotice />
        </div>
        {reporting && (
          <div {...spatial(PANEL_DEPTH.sheet)}>
            <ReportSheet
              key={reporting.id}
              reply={reporting.text}
              destination={reportTarget}
              onHide={() => agent.services.conversation.actions.markReported(reporting.id)}
              onClose={() => setReportingId(null)}
            />
          </div>
        )}
      </div>
    </div>
  )
}
