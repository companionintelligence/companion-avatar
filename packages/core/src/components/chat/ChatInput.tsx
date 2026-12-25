import { useMemo, memo, useCallback } from "react"
import { useSharedRow } from '../../app/layoutService'
import { useXRLayout } from '../../utils/useXRLayout'

interface ChatInputProps {
  message: string
  onMessageChange: (message: string) => void
  onSubmit: (message: string) => void
  onKeyPress: (e: React.KeyboardEvent) => void
  isRecording: boolean
  vadListening?: boolean
  vadDetecting?: boolean
  sttTranscript?: string
  sttListening?: boolean
  /** Whether the control bar is open. Collapsed, the bar leaves the bottom row, and the box drops down into it. */
  controlsOpen?: boolean
  /** One line above the field that is always in sight: who, or what, is answering. */
  notice?: string
}

export const ChatInput = memo(({
  message,
  onMessageChange,
  onSubmit,
  onKeyPress,
  isRecording,
  vadListening = false,
  vadDetecting = false,
  sttTranscript = '',
  sttListening = false,
  controlsOpen = true,
  notice
}: ChatInputProps) => {
  const isMobile = window.innerWidth <= 768
  // Collapsed, the bottom row holds only the Controls button and the voice pill at the left. A wide screen has room for the
  // centred box beside them; a narrower one keeps it just above them, so the box never covers the pill.
  const inRow = useSharedRow(controlsOpen)
  const rest = controlsOpen ? (isMobile ? '10.75rem' : '7.5rem') : inRow ? '1.25rem' : '5.5rem'
  const { isXR } = useXRLayout()

  // The detector can listen for minutes between utterances. Only the live
  // utterance owns the field. Preserve any typed draft while showing it.
  const dictating = isRecording && (vadDetecting || sttListening)
  const displayValue = dictating && sttTranscript ? (message + ' ' + sttTranscript).trim() : message

  const placeholder = useMemo(() => {
    if (!isRecording) return 'Type your message here...'
    if (vadDetecting) return '🎤 Listening...'
    if (sttListening) return '🎤 Transcribing…'
    if (vadListening) return 'Mic on · Speak or type'
    return 'Mic starting… You can type'
  }, [isRecording, vadListening, vadDetecting, sttListening])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (!dictating) onMessageChange(e.target.value)
  }, [dictating, onMessageChange])

  const handleSubmit = useCallback(() => {
    onSubmit(message)
  }, [message, onSubmit])
  return (
    <div
      style={{
        position: 'absolute',
        // The control bar sits at `bottom: 1.25rem`. On desktop it is one row
        // (~3.5rem incl. labels) and 7.5rem clears it comfortably; on a phone
        // eight controls wrap to two 44 px rows — 124 px of bar, topping out at
        // 9rem — and the input at 7.5rem was underneath it. 10.75rem leaves a
        // 28 px gap between the two, which is what the mobile capture wanted.
        bottom: `calc(${isXR ? '9rem' : `var(--bay-composer-bottom, ${rest})`} + env(safe-area-inset-bottom))`,
        // `left: 50%` shrink-to-fits against half the screen; with an explicit
        // width that is survivable, but `maxWidth: 90%` then resolves against
        // that same half, so the input was capped at 45% of a phone screen.
        // Span the surface and centre with auto margins instead.
        left: 0,
        right: 0,
        zIndex: 1000,
        width: isXR ? '30rem' : isMobile ? '18.75rem' : '25rem',
        maxWidth: 'calc(100% - 2rem)',
        margin: '0 auto',
        pointerEvents: 'none'
      }}
    >
      {/* Plain text ahead of the field, so a screen reader comes to it once and never announces it again. Its own
          dark ground keeps it readable on every scene. It may be wider than the field, to stay on one line. */}
      {notice && (
        <p
          style={{
            position: 'relative',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'max-content',
            maxWidth: 'calc(100vw - 1rem)',
            boxSizing: 'border-box',
            margin: '0 0 0.5rem',
            padding: '0.2rem 0.5rem',
            borderRadius: '0.8rem',
            background: 'rgba(16,35,37,0.86)',
            color: '#e2e8f0',
            fontFamily: "var(--font-sans, 'Manrope', system-ui, sans-serif)",
            fontSize: isXR ? '0.9rem' : '0.75rem',
            fontWeight: 500,
            lineHeight: 1.4,
            textAlign: 'center',
            textWrap: 'balance'
          }}
        >
          {notice}
        </p>
      )}
      <div style={{ pointerEvents: 'auto' }}>
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem'
          }}
        >
          {/* Text Input Container */}
          <div
            style={{
              position: 'relative',
              width: '100%'
            }}
          >
            <textarea
              className="chat-input"
              aria-label="Message"
              style={{
                // A block, so no line-gap sits under it and it shares a baseline with the microphone button beside it.
                display: 'block',
                width: '100%',
                padding: isXR ? '0.9rem 3.5rem 0.9rem 1.5rem' : '0.75rem 3.6rem 0.75rem 1.25rem',
                borderRadius: 'var(--radius-lg, 5px)',
                resize: 'none',
                border: 'none',
                outlineOffset: '3px',
                background: 'rgba(16,35,37,0.94)',
                color: '#FFFFFF',
                overflow: 'auto',
                fontFamily:
                  "var(--font-sans, 'Manrope', system-ui, sans-serif)",
                fontSize: isXR ? '1.1rem' : '1rem',
                lineHeight: isXR ? '1.6' : '1.5',
                boxShadow: '0 0.0625rem 0.125rem rgba(0,0,0,0.03)',
                boxSizing: 'border-box',
                ...(vadDetecting && { background: '#134749' }),
                ...(sttListening && !vadDetecting && { background: '#562e21' })
              }}
              rows={1}
              placeholder={placeholder}
              value={displayValue}
              onChange={handleInputChange}
              onKeyPress={onKeyPress}
              readOnly={dictating}
            />

            {/* Send Button - positioned inside the text field */}
            <div
              style={{
                position: 'absolute',
                // As far from the end of the field as from its top and bottom.
                right: isXR ? '0.4rem' : '0.125rem',
                top: '50%',
                transform: 'translateY(-50%)',
                zIndex: 1
              }}
            >
              <button
                aria-label="Send message"
                onClick={handleSubmit}
                style={{
                  background: 'var(--primary)',
                  border: '0.0625rem solid var(--primary)',
                  borderRadius: 'var(--radius-sm, 3px)',
                  width: '2.75rem',
                  height: '2.75rem',
                  cursor: 'pointer',
                  color: 'var(--primary-foreground)',
                  fontSize: isXR ? '1rem' : '0.875rem',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 0.125rem 0.25rem rgba(0,0,0,0.04)',
                  transition: 'all 0.2s ease'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'scale(1.1)'
                  e.currentTarget.style.boxShadow = '0 0.25rem 0.5rem rgba(0,0,0,0.15)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'scale(1)'
                  e.currentTarget.style.boxShadow = '0 0.125rem 0.25rem rgba(0,0,0,0.04)'
                }}
              >
                ➤
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})

ChatInput.displayName = 'ChatInput'
