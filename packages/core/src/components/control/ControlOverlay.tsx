import { useSimpleStore } from '@hexafield/simple-store/react'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'

import { ToggleButton } from '../common/ToggleButton'
import type { XRStore } from '@react-three/xr'
import type { AppConfig } from '../../app/appConfig'
import type { AgentService } from '../../services/useAgent'
import type { ActivationState } from '../../services/llm/config/llmConfig'
import { ControlPanel } from './ControlPanel'
import { SettingsPanel } from './SettingsPanel'
import type { SceneActions } from '../scene/Scene3D'
import { AvatarInScene } from '../scene/avatar/avatarInScene'
import { AvatarState, nobodyHere } from '../scene/avatar/avatarState'
import { isNativeShell } from '../../config/nativeShell'
import { describeTalkReason } from '../../services/talk/talkService'
import { useTalkService } from '../../services/talk/useTalkService'

interface ControlOverlayProps {
  config: AppConfig
  handleAppStateChange: (newAppState: AppConfig) => void
  agent: AgentService
  xrStore: XRStore | null
  sceneActions?: SceneActions | null
  activationState?: ActivationState
  onActivationStateChange?: (state: ActivationState) => void
  /** Controlled open state of the panel. Leave both props out to let the overlay own the state. */
  controlsOpen?: boolean
  onControlsOpenChange?: (open: boolean) => void
}


/** Button text for each talk state. While connecting or live, the same button cancels or ends the conversation. */
const TALK_LABELS = {
  idle: 'Talk live',
  connecting: 'Cancel',
  live: 'End talk',
  ended: 'Talk again',
  error: 'Talk live'
} as const

/** What to tell the visitor when a session does not start. */
function whyNotStarted(mode: 'AR' | 'VR', error: unknown): string {
  const { name } = error as DOMException
  // Pressed again while the first press is being answered.
  if (name === 'InvalidStateError') return ''
  return name === 'NotAllowedError' ? `${mode} needs your permission to start.` : `${mode} could not start this time.`
}

export const ControlOverlay = memo(({
  config,
  handleAppStateChange,
  agent,
  xrStore,
  sceneActions,
  activationState,
  onActivationStateChange,
  controlsOpen,
  onControlsOpenChange
}: ControlOverlayProps) => {
  const [openState, setOpenState] = useState(true)
  const isButtonsVisible = controlsOpen ?? openState
  const setIsButtonsVisible = onControlsOpenChange ?? setOpenState
  const [showSettings, setShowSettings] = useState(false)
  const [xrMode, setXrMode] = useState<XRSessionMode | null>(null)
  const [xrSessionActive, setXrSessionActive] = useState(false)
  const [xrSupport, setXrSupport] = useState({ ar: false, vr: false })
  const [xrProblem, setXrProblem] = useState('')
  const talk = useTalkService()
  const nobody = nobodyHere(useSimpleStore(AvatarState)[0])
  // Where nobody can be shown there is nobody to wait for, and the room can still be looked at.
  const avatarLoading = !useSimpleStore(AvatarInScene)[0] && !nobody

  // Changing the display mode must never change microphone permission or voice intent.
  const handleEnterARMode = useCallback(() => {
    setXrProblem('')
    xrStore?.enterAR().catch((error) => setXrProblem(whyNotStarted('AR', error)))
  }, [xrStore])

  const handleEnterVRMode = useCallback(() => {
    setXrProblem('')
    xrStore?.enterVR().catch((error) => setXrProblem(whyNotStarted('VR', error)))
  }, [xrStore])

  const handleExitXR = useCallback(() => {
    const session = xrStore?.getState().session
    session?.end()
  }, [xrStore])

  const handleRecenter = useCallback(() => {
    sceneActions?.recenter()
  }, [sceneActions])

  const handleScaleUp = useCallback(() => {
    sceneActions?.resize('bigger')
  }, [sceneActions])

  const handleScaleDown = useCallback(() => {
    sceneActions?.resize('smaller')
  }, [sceneActions])

  useEffect(() => {
    if (!xrStore) return
    const unsub = xrStore.subscribe((state) => {
      setXrMode(state.mode)
      setXrSessionActive(!!state.session)
    })
    return () => {
      unsub()
    }
  }, [xrStore])

  useEffect(() => {
    if (!xrStore) return
    let cancelled = false
    async function checkSupport() {
      if (!('xr' in navigator) || !navigator.xr?.isSessionSupported) {
        if (!cancelled) setXrSupport({ ar: false, vr: false })
        return
      }
      try {
        const [ar, vr] = await Promise.all([
          navigator.xr.isSessionSupported('immersive-ar'),
          navigator.xr.isSessionSupported('immersive-vr')
        ])
        if (!cancelled) setXrSupport({ ar, vr })
      } catch {
        if (!cancelled) setXrSupport({ ar: false, vr: false })
      }
    }
    checkSupport()
    return () => {
      cancelled = true
    }
  }, [xrStore])

  // A mouse can find out why a button is off. On a touch screen and in the apps only what works is offered.
  const [saysWhyNot] = useState(() => !isNativeShell() && !window.matchMedia('(pointer: coarse)').matches)
  const offersXR = (possible: boolean) => !xrSessionActive && (possible || saysWhyNot)

  const xrStatusText = useMemo(() => {
    if (xrSessionActive) return xrMode === 'immersive-vr' ? 'VR is on' : 'AR is on'
    if (xrProblem) return xrProblem
    const ready = [xrSupport.vr && 'VR', xrSupport.ar && 'AR'].filter(Boolean)
    // A headset shows no tooltips, so this line says what the buttons wait for.
    if (ready.length && avatarLoading) return 'Waiting for the avatar'
    return ready.length ? `${ready.join(' and ')} ready` : ''
  }, [xrSessionActive, xrMode, xrSupport, xrProblem, avatarLoading])
  return (
    <>
      <ToggleButton
        isVisible={isButtonsVisible}
        onToggle={() => setIsButtonsVisible(!isButtonsVisible)}
        label="Controls"
        position="bottom-left"
      />
      <ControlPanel
        config={config} 
        isRecording={config.microphone}
        handleAppStateChange={handleAppStateChange}
        onEnterARMode={offersXR(xrSupport.ar) ? handleEnterARMode : undefined}
        onEnterVRMode={offersXR(xrSupport.vr) ? handleEnterVRMode : undefined}
        onExitXR={xrSessionActive ? handleExitXR : undefined}
        onRecenter={nobody ? undefined : handleRecenter}
        onScaleUp={nobody ? undefined : handleScaleUp}
        onScaleDown={nobody ? undefined : handleScaleDown}
        onOpenSettings={() => setShowSettings(true)}
        xrStatusText={xrStatusText}
        xrCanEnterAR={xrSupport.ar}
        xrCanEnterVR={xrSupport.vr}
        avatarLoading={avatarLoading}
        vadDetecting={agent.state.vadIsDetecting}
        ttsActive={agent.state.ttsIsSpeaking}
        isVisible={isButtonsVisible}
      />

      <SettingsPanel
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        activationState={activationState}
        onActivationStateChange={onActivationStateChange}
      />

      {/* Talk live: a conversation with the companion's voice agent. Off unless the build sets VITE_TALK_ENABLED=true. */}
      {import.meta.env.VITE_TALK_ENABLED === 'true' && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(1rem + env(safe-area-inset-top))',
            right: 'calc(1rem + env(safe-area-inset-right))',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '0.25rem'
          }}
        >
          <button
            type="button"
            onClick={talk.state === 'live' || talk.state === 'connecting' ? talk.stop : talk.start}
            style={{
              padding: '0.5rem 0.875rem',
              borderRadius: 'var(--radius-sm, 3px)',
              cursor: 'pointer',
              fontSize: '0.8125rem',
              fontWeight: 600,
              background: 'var(--xr-glass-bg)',
              border: '0.0625rem solid var(--xr-glass-border)',
              color: 'var(--card-foreground)'
            }}
          >
            {TALK_LABELS[talk.state]}
          </button>
          <span role="status" style={{ fontSize: '0.75rem', color: 'var(--muted-foreground)' }}>
            {describeTalkReason(talk.reason)}
          </span>
        </div>
      )}
    </>
  )
})
