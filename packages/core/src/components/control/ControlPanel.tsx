import { memo, useRef, type ReactNode } from 'react'
import {
  AudioLines,
  Crosshair,
  Cuboid,
  Mic,
  Minus,
  Plus,
  RectangleGoggles,
  Settings,
  X
} from 'lucide-react'
import { type AppConfig } from '../../app/appConfig'
import { ControlButton } from '../common/ControlButton'
import { useHeightVariable } from '../common/useHeightVariable'
import { useResponsiveLayout } from '../../app/layoutService'
import { useXRLayout } from '../../utils/useXRLayout'

interface ControlPanelProps {
  config: AppConfig
  isRecording: boolean
  handleAppStateChange: (newAppState: AppConfig) => void
  onEnterARMode?: () => void
  onEnterVRMode?: () => void
  onExitXR?: () => void
  onRecenter?: () => void
  onScaleUp?: () => void
  onScaleDown?: () => void
  onOpenSettings?: () => void
  /** Said under the buttons, when there is something to say. */
  xrStatusText?: string
  xrCanEnterAR?: boolean
  xrCanEnterVR?: boolean
  /** No avatar stands in the scene yet. A headset entered now would leave its wearer standing in the avatar's place. */
  avatarLoading?: boolean
  vadDetecting?: boolean
  ttsActive?: boolean
  isVisible: boolean
}

/**
 * A control action rendered as a lucide icon plus an optional short text label.
 * Labels are the canon's answer to "emoji-only is cryptic": they show wherever
 * there is room for them, a headset's browser included, and hide on the compact
 * mobile bar (where horizontal space is tight).
 */
function LabeledControl({
  icon,
  label,
  showLabel,
  size,
  onClick,
  tooltipContent,
  isActive,
  disabled = false
}: {
  icon: ReactNode
  label: string
  showLabel: boolean
  size: number
  onClick: () => void
  tooltipContent?: string
  /** For the one button that is a switch. */
  isActive?: boolean
  disabled?: boolean
}) {
  return (
    <div>
      <ControlButton
        isActive={isActive}
        size={size}
        onClick={onClick}
        disabled={disabled}
        tooltipContent={tooltipContent}
        ariaLabel={label}
      >
        {icon}
      </ControlButton>
      {/* The button has the name already. */}
      {showLabel && <span aria-hidden>{label}</span>}
    </div>
  )
}

export const ControlPanel = memo(({
  config,
  handleAppStateChange,
  isRecording,
  onEnterARMode,
  onEnterVRMode,
  onExitXR,
  onRecenter,
  onScaleUp,
  onScaleDown,
  onOpenSettings,
  xrStatusText,
  xrCanEnterAR = false,
  xrCanEnterVR = false,
  avatarLoading = false,
  vadDetecting = false,
  isVisible
}: ControlPanelProps) => {
  const { isMobile } = useResponsiveLayout(768)
  const { isXR } = useXRLayout()
  const bar = useRef<HTMLDivElement>(null)
  useHeightVariable('--bar-height', bar)

  // Per-surface sizing: larger, glove-friendly hit targets in XR; compact on mobile.
  const controlButtonSize = isXR ? 56 : isMobile ? 44 : 48
  // A headset's browser has as much room as a computer's, and "Enter VR" is what people look for there.
  const showLabels = !isMobile
  // Size the glyph to the button; lucide strokes read well around ~45% of the box.
  const iconSize = Math.round(controlButtonSize * 0.45)

  const micIcon = vadDetecting ? (
    <AudioLines size={iconSize} aria-hidden />
  ) : (
    <Mic size={iconSize} aria-hidden />
  )

  const enterTooltip = (mode: 'VR' | 'AR', supported: boolean, what: string) =>
    !supported ? `No ${mode} on this device` : avatarLoading ? 'Waiting for the avatar' : what

  return (
    <div ref={bar} className="control-bar" data-open={isVisible} data-xr={isXR || undefined}>
      <div>
        <LabeledControl
          icon={micIcon}
          label={vadDetecting ? 'Listening' : isRecording ? 'Mic on' : 'Mic'}
          showLabel={showLabels}
          isActive={isRecording}
          size={controlButtonSize}
          onClick={() => handleAppStateChange({ ...config, microphone: !config.microphone })}
          tooltipContent={
            isRecording ? (vadDetecting ? 'Hearing you' : 'Listening. Press to turn it off') : 'Talk with your voice'
          }
        />

        {onEnterVRMode && (
          <LabeledControl
            icon={<RectangleGoggles size={iconSize} aria-hidden />}
            label="Enter VR"
            showLabel={showLabels}
            size={controlButtonSize}
            onClick={onEnterVRMode}
            disabled={!xrCanEnterVR || avatarLoading}
            tooltipContent={enterTooltip('VR', xrCanEnterVR, 'Stand in the scene')}
          />
        )}

        {onEnterARMode && (
          <LabeledControl
            icon={<Cuboid size={iconSize} aria-hidden />}
            label="Enter AR"
            showLabel={showLabels}
            size={controlButtonSize}
            onClick={onEnterARMode}
            disabled={!xrCanEnterAR || avatarLoading}
            tooltipContent={enterTooltip('AR', xrCanEnterAR, 'See the avatar in your room')}
          />
        )}

        {onExitXR && (
          <LabeledControl
            icon={<X size={iconSize} aria-hidden />}
            label="Exit XR"
            showLabel={showLabels}
            size={controlButtonSize}
            onClick={onExitXR}
            tooltipContent="Leave VR or AR"
          />
        )}

        {onRecenter && (
          <LabeledControl
            icon={<Crosshair size={iconSize} aria-hidden />}
            label="Recenter"
            showLabel={showLabels}
            size={controlButtonSize}
            onClick={onRecenter}
            tooltipContent="Face the avatar again"
          />
        )}

        {onScaleDown && (
          <LabeledControl
            icon={<Minus size={iconSize} aria-hidden />}
            label="Smaller"
            showLabel={showLabels}
            size={controlButtonSize}
            onClick={onScaleDown}
            tooltipContent="Make the avatar smaller"
          />
        )}

        {onScaleUp && (
          <LabeledControl
            icon={<Plus size={iconSize} aria-hidden />}
            label="Larger"
            showLabel={showLabels}
            size={controlButtonSize}
            onClick={onScaleUp}
            tooltipContent="Make the avatar larger"
          />
        )}

        {onOpenSettings && (
          <LabeledControl
            icon={<Settings size={iconSize} aria-hidden />}
            label="Settings"
            showLabel={showLabels}
            size={controlButtonSize}
            onClick={onOpenSettings}
            tooltipContent="Avatar, voice and connection"
          />
        )}

        {/* Always there, so that a change in it is read out. */}
        <p role="status">{xrStatusText}</p>
      </div>
    </div>
  )
})

ControlPanel.displayName = 'ControlPanel'
