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
    case 'speech-down':
      return (
        `This ${native ? 'device' : 'browser'} can’t reach its speech recognition service, so your voice ` +
        `can’t be turned into text. Try again later${native ? '' : ' or in another browser'}, or type instead.`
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
        // Where the captions are, clear of the avatar's face, but all on a page that is no higher than the notice.
        bottom: 'min(var(--caption-bottom, 11rem), 100% - 11rem)',
        left: 0,
        right: 0,
        margin: '0 auto',
        width: 'min(22rem, calc(100% - 2rem))',
        boxSizing: 'border-box',
        zIndex: 1100,
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        padding: '1rem',
        borderRadius: 'var(--radius-lg)',
        background: 'var(--card)',
        border: '0.0625rem solid var(--xr-glass-border)',
        boxShadow: 'var(--xr-elevation)',
        color: 'var(--card-foreground)'
      }}
    >
      <p style={{ flex: 1, margin: 0, fontSize: '0.9rem', lineHeight: 1.5 }}>{wording(problem, isNativeShell())}</p>
      <button type="button" onClick={onDismiss} style={sheetButtonStyle}>
        OK
      </button>
    </div>
  )
}
