import { useMemo, type CSSProperties } from 'react'
import { useXRLayout } from '../../utils/useXRLayout'
import { type ActivationState, type LLMProvider } from '../../services/llm/config/llmConfig'
import { useConnectionCheck } from '../../services/connection/useConnectionCheck'
import type { ConnectionTarget } from '../../services/connection/connectionHealth'
import { ConnectionStatusPanel } from './ConnectionStatusPanel'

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
  const { healthState, health, healthError, checkConnection } = useConnectionCheck(
    llmProvider,
    onActivationStateChange,
    llmTarget
  )

  const cardStyle = useMemo<CSSProperties>(
    () => ({
      width: isXR ? '28rem' : '22rem',
      maxWidth: '90vw',
      maxHeight: '90vh',
      overflowY: 'auto',
      padding: isXR ? '1.5rem' : '1.25rem',
      borderRadius: 'var(--radius-lg, 5px)',
      background: 'linear-gradient(180deg, rgba(16,25,30,0.85) 0%, rgba(17,43,48,0.85) 100%)',
      border: '0.0625rem solid rgba(255,255,255,0.12)',
      boxShadow: '0 0.5rem 1.5rem rgba(0,0,0,0.3)',
      color: '#FFFFFF'
    }),
    [isXR]
  )

  if (!isOpen) return null

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 1200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--xr-scrim-bg)',
        backdropFilter: 'var(--xr-scrim-filter)'
      }}
    >
      <div style={cardStyle}>
        <div
          style={{
            fontSize: isXR ? '1.4rem' : '1.2rem',
            fontWeight: 600,
            marginBottom: '0.5rem'
          }}
        >
          Start your companion
        </div>
        {llmProvider === 'script' ? (
          // No server means nothing to check. Saying what the replies are matters more: they are scripted.
          <div style={{ fontSize: isXR ? '1.05rem' : '0.95rem', lineHeight: 1.5, opacity: 0.9, marginBottom: '1.25rem' }}>
            <p style={{ margin: '0 0 0.75rem' }}>
              The avatar answers with a few scripted lines on this device: there is no AI model and no server
              behind them.
            </p>
            <p style={{ margin: '0 0 0.75rem' }}>
              To talk with a real model, add your own server: open Controls, then Settings.
            </p>
            <p style={{ margin: 0 }}>Type a message, or turn on the microphone whenever you want to talk.</p>
          </div>
        ) : (
          <>
            <div
              style={{
                fontSize: isXR ? '1.05rem' : '0.95rem',
                lineHeight: 1.5,
                opacity: 0.9,
                marginBottom: '1.25rem'
              }}
            >
              Check the connection before your first answer. You can type a message, or turn on the
              microphone whenever you want to talk.
            </div>

            <div
              style={{
                marginBottom: '1.25rem',
                padding: '0.75rem',
                borderRadius: 'var(--radius-lg, 5px)',
                border: '0.0625rem solid rgba(255,255,255,0.14)',
                background: 'rgba(0,0,0,0.16)'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  marginBottom: '0.45rem'
                }}
              >
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>Connection truth</div>
                  <div style={{ fontSize: '0.75rem', opacity: 0.75 }}>Know what kind of session you are starting.</div>
                </div>
                <button
                  type="button"
                  onClick={() => void checkConnection()}
                  disabled={healthState === 'checking'}
                  style={{
                    flexShrink: 0,
                    background: 'transparent',
                    border: '0.0625rem solid rgba(255,255,255,0.25)',
                    color: '#FFFFFF',
                    padding: '0.45rem 0.6rem',
                    borderRadius: 'var(--radius-sm, 3px)',
                    fontSize: '0.75rem',
                    cursor: healthState === 'checking' ? 'wait' : 'pointer',
                    opacity: healthState === 'checking' ? 0.65 : 1
                  }}
                >
                  {healthState === 'checking' ? 'Checking…' : 'Check connection'}
                </button>
              </div>

              <ConnectionStatusPanel
                activationState={activationState}
                healthState={healthState}
                health={health}
                healthError={healthError}
                textStyle={{ fontSize: '0.78rem', opacity: 0.85 }}
              />
            </div>
          </>
        )}

        {/* One neutral button, and no permission request behind it (App Review guideline 5.1.1(iv)). */}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onContinue}
            style={{
              background: 'linear-gradient(135deg, rgba(0,131,145,0.6) 0%, rgba(15,113,122,0.6) 100%)',
              border: '0.0625rem solid rgba(0,131,145,0.4)',
              color: '#FFFFFF',
              padding: isXR ? '0.75rem 1.25rem' : '0.6rem 1rem',
              borderRadius: 'var(--radius-sm, 3px)',
              fontSize: isXR ? '1rem' : '0.9rem',
              cursor: 'pointer',
              boxShadow: '0 0.25rem 0.5rem rgba(0,0,0,0.2)'
            }}
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  )
}
