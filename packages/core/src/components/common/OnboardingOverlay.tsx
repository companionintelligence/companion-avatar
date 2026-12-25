import { useRef, type CSSProperties } from 'react'
import { useXRLayout } from '../../utils/useXRLayout'
import type { ActivationState, LLMProvider } from '../../services/llm/config/llmConfig'
import type { ConnectionTarget } from '../../services/connection/connectionHealth'
import { ConnectionStatusPanel } from './ConnectionStatusPanel'
import { sheetCardStyle, sheetOverlayStyle, sheetPrimaryButtonStyle } from './sheetStyles'
import { useModal } from './useModal'

interface OnboardingOverlayProps {
  isOpen: boolean
  /** Closes the card. It asks for nothing: the microphone is asked for when voice input is first used. */
  onContinue: () => void
  activationState?: ActivationState
  llmProvider?: LLMProvider
  /** The server and model saved for that provider; see `connectionTargetFor`. */
  llmTarget?: ConnectionTarget
  onActivationStateChange?: (state: ActivationState) => void
}

export const OnboardingOverlay = ({
  isOpen,
  onContinue,
  activationState = 'unverified',
  llmProvider = 'proxy',
  llmTarget,
  onActivationStateChange
}: OnboardingOverlayProps) => {
  const { isXR } = useXRLayout()
  const card = useRef<HTMLDivElement>(null)
  useModal(card, onContinue, isOpen)

  if (!isOpen) return null

  const textStyle: CSSProperties = { margin: '0 0 0.75rem' }
  return (
    <div style={sheetOverlayStyle(1200)}>
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        tabIndex={-1}
        style={{ ...sheetCardStyle, width: isXR ? '28rem' : '24rem' }}
      >
        <h2 id="onboarding-title" style={{ fontSize: isXR ? '1.4rem' : '1.1rem', margin: '0 0 0.75rem' }}>
          Start your companion
        </h2>
        {/* Scrolls on its own, so the button below stays on screen. Focusable, to scroll it from a keyboard. */}
        <div
          role="region"
          aria-label="Before you start"
          tabIndex={0}
          style={{
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: 'auto',
            fontSize: isXR ? '1.05rem' : '0.95rem',
            lineHeight: 1.5
          }}
        >
          {llmProvider === 'script' ? (
            // No server means nothing to check. Saying what the replies are matters more: they are scripted.
            <>
              <p style={textStyle}>
                The avatar answers with a few scripted lines on this device: there is no AI model and no
                server behind them.
              </p>
              <p style={textStyle}>
                To talk with a real model, add your own server: open Controls, then Settings.
              </p>
            </>
          ) : (
            <p style={textStyle}>Check the connection before your first answer.</p>
          )}
          <p style={textStyle}>
            Type a message, or turn on the microphone whenever you want to talk. Ask “What can I say?” to hear
            what the avatar can do.
          </p>
          {llmProvider !== 'script' && (
            <ConnectionStatusPanel
              activationState={activationState}
              provider={llmProvider}
              target={llmTarget}
              onActivationStateChange={onActivationStateChange}
            />
          )}
        </div>

        {/* One neutral button, and no permission request behind it (App Review guideline 5.1.1(iv)). */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.75rem' }}>
          <button type="button" onClick={onContinue} style={sheetPrimaryButtonStyle}>
            Continue
          </button>
        </div>
      </div>
    </div>
  )
}
