import { useMemo, memo, useCallback } from "react"
import { useXRLayout } from '../../utils/useXRLayout'

interface ChatInputProps {
  message: string
  onMessageChange: (message: string) => void
  onSubmit: (message: string) => void
  onKeyPress: (e: React.KeyboardEvent) => void
  isRecording: boolean
  vadDetecting?: boolean
  sttTranscript?: string
  sttListening?: boolean
  /** Whether the control bar is open. Collapsed, the bar leaves the bottom row, and the box drops down into it. */
  controlsOpen?: boolean
}

export const ChatInput = memo(({
  message,
  onMessageChange,
  onSubmit,
  onKeyPress,
  isRecording,
  vadDetecting = false,
  sttTranscript = '',
  sttListening = false,
  controlsOpen = true
}: ChatInputProps) => {
  const isMobile = window.innerWidth <= 768
  // Collapsed, the bottom row holds only the Controls button and the voice pill at the left. A wide screen has room for the
  // centred box beside them; a narrower one keeps it just above them, so the box never covers the pill.
  const lowRow = !controlsOpen && window.innerWidth >= 900
  const { isXR } = useXRLayout()

  const displayValue = useMemo(() => {
    return isRecording && sttTranscript ? (message + ' ' + sttTranscript).trim() : message
  }, [isRecording, sttTranscript, message])

  const placeholder = useMemo(() => {
    if (!isRecording) return 'Type your message here...'
    if (vadDetecting) return '🎤 Listening...'
    if (sttListening) return '🎤 STT Ready - Speak now'
    return '🎤 Starting...'
  }, [isRecording, vadDetecting, sttListening])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (!isRecording) onMessageChange(e.target.value)
  }, [isRecording, onMessageChange])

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
        bottom: `calc(${isXR ? '9rem' : !controlsOpen ? (lowRow ? '1.25rem' : '5.5rem') : isMobile ? '10.75rem' : '7.5rem'} + env(safe-area-inset-bottom))`,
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
              style={{
                // A block, so no line-gap sits under it and it shares a baseline with the microphone button beside it.
                display: 'block',
                width: '100%',
                padding: isXR ? '0.9rem 3.5rem 0.9rem 1.5rem' : '0.75rem 3.125rem 0.75rem 1.25rem',
                borderRadius: 'var(--radius-lg, 5px)',
                resize: 'none',
                border: 'none',
                outline: 'none',
                background: 'rgba(255,255,255,0.02)',
                backdropFilter: 'blur(1.25rem)',
                color: '#FFFFFF',
                overflow: 'auto',
                fontFamily:
                  "var(--font-sans, 'Manrope', system-ui, sans-serif)",
                fontSize: isXR ? '1.1rem' : '1rem',
                lineHeight: isXR ? '1.6' : '1.5',
                boxShadow: '0 0.0625rem 0.125rem rgba(0,0,0,0.03)',
                boxSizing: 'border-box',
                ...(vadDetecting && { background: 'rgba(15,113,122,0.15)' }),
                ...(sttListening && !vadDetecting && { background: 'rgba(255,107,53,0.15)' })
              }}
              rows={1}
              placeholder={placeholder}
              value={displayValue}
              onChange={handleInputChange}
              onKeyPress={onKeyPress}
              readOnly={isRecording}
            />

            {/* Send Button - positioned inside the text field */}
            <div
              style={{
                position: 'absolute',
                right: '0.375rem',
                top: '45%',
                transform: 'translateY(-50%)',
                zIndex: 1
              }}
            >
              <button
                onClick={handleSubmit}
                style={{
                  background: 'var(--primary)',
                  border: '0.0625rem solid var(--primary)',
                  borderRadius: 'var(--radius-sm, 3px)',
                  width: isXR ? '2.5rem' : '2rem',
                  height: isXR ? '2.5rem' : '2rem',
                  cursor: 'pointer',
                  color: 'var(--primary-foreground)',
                  fontSize: isXR ? '1rem' : '0.875rem',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 0.125rem 0.25rem rgba(0,0,0,0.04)',
                  transition: 'all 0.2s ease',
                  backdropFilter: 'blur(1.25rem)'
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
