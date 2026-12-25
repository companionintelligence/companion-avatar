import { isNativeShell } from '../../config/nativeShell'
import type { MicrophoneProblem } from '../../services/vad/microphoneProblem'
import { sheetButtonStyle } from './sheetStyles'

/** What happened, and what to do about it. In the apps a permission is in the device's Settings. */
function wording(problem: MicrophoneProblem, native: boolean): string {
  switch (problem) {
    case 'denied':
      return native
        ? 'Companion Avatar isn’t allowed to use the microphone. Allow it in your device’s Settings, or type instead.'
        : 'The microphone is blocked. Allow it for this site in your browser’s settings, or type instead.'
    case 'speech-denied':
      return (
        'Speech recognition isn’t allowed or is turned off, so your voice can’t be turned into text. ' +
        `Check your ${native ? 'device’s' : 'browser’s'} settings, or type instead.`
      )
    case 'missing':
      return 'No usable microphone was found. You can type instead.'
    case 'failed':
      return 'Voice input couldn’t start. You can type instead.'
  }
}

interface MicrophoneNoticeProps {
  /** Why voice input could not start; null shows nothing. */
  problem: MicrophoneProblem | null
  onDismiss: () => void
}

/** Says why the microphone went off again, on every layout: the status pill hides while the controls are open. */
export const MicrophoneNotice = ({ problem, onDismiss }: MicrophoneNoticeProps) => {
  if (!problem) return null
  return (
    <div
      role="alert"
      style={{
        position: 'absolute',
        top: 'calc(env(safe-area-inset-top) + 5rem)',
        left: 0,
        right: 0,
        margin: '0 auto',
        width: 'min(22rem, calc(100% - 2rem))',
        boxSizing: 'border-box',
        zIndex: 1100,
        padding: '1rem',
        borderRadius: 'var(--radius-lg)',
        background: 'var(--card)',
        border: '0.0625rem solid var(--xr-glass-border)',
        boxShadow: 'var(--xr-elevation)',
        color: 'var(--card-foreground)'
      }}
    >
      <p style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', lineHeight: 1.5 }}>{wording(problem, isNativeShell())}</p>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={onDismiss} style={sheetButtonStyle}>
          OK
        </button>
      </div>
    </div>
  )
}
