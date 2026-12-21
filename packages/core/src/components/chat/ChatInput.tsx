import { useMemo, memo, useCallback } from "react"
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
  sttListening = false
}: ChatInputProps) => {
  const isMobile = window.innerWidth <= 768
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
        bottom: `calc(${isXR ? '9rem' : isMobile ? 'var(--bay-composer-bottom, 10.75rem)' : 'var(--bay-composer-bottom, 7.5rem)'} + env(safe-area-inset-bottom))`,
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
              aria-label="Message"
              style={{
                width: '100%',
                padding: isXR ? '0.9rem 3.5rem 0.9rem 1.5rem' : '0.75rem 3.6rem 0.75rem 1.25rem',
                borderRadius: '9999px',
                resize: 'none',
                border: 'none',
                outlineOffset: '3px',
                background: 'rgba(16,35,37,0.94)',
                backdropFilter: 'blur(1.25rem)',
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
                right: '0.375rem',
                top: '46%',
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
                  borderRadius: '50%',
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
