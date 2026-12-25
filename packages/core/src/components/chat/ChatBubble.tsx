import { Flag } from 'lucide-react'

interface ChatBubbleProps {
  characterName?: string
  message: {
    id: string
    text: string
    isUser: boolean
    reported?: boolean
    notice?: boolean
  }
  /** Given, a reply offers a Report button. The person's own messages and the app's notices never do. */
  onReport?: () => void
}

export const ChatBubble = ({ message, onReport, characterName = 'Assistant' }: ChatBubbleProps) => {
  const canReport = !message.isUser && !message.reported && !message.notice && Boolean(onReport)

  return (
    // data-chat-message and data-chat-text are what the e2e suite reads a conversation by
    // (tests/agent.spec.ts); the bubbles have no other stable hook.
    <div
      data-chat-message={message.isUser ? 'user' : 'assistant'}
      style={{
        margin: '0.5rem 0',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.5rem',
        flexDirection: message.isUser ? 'row-reverse' : 'row'
      }}
    >
      {/* Profile Picture Placeholder */}
      <div
        style={{
          width: '2rem',
          height: '2rem',
          borderRadius: '50%',
          background: message.isUser
            ? 'linear-gradient(135deg, var(--primary), var(--ring))'
            : 'linear-gradient(135deg, var(--accent), var(--primary))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '0.75rem',
          fontWeight: '600',
          color: 'white',
          flexShrink: 0,
          boxShadow: '0 0.125rem 0.25rem rgba(0,0,0,0.1)'
        }}
      >
        {message.isUser ? 'U' : characterName.charAt(0)}
      </div>

      {/* Message Content */}
      <div
        style={{
          position: 'relative',
          maxWidth: '70%',
          padding: '0.5rem 0.75rem',
          borderRadius: 'var(--radius-lg, 5px)',
          background: message.isUser
            ? 'linear-gradient(135deg, rgba(0,131,145,0.25) 0%, rgba(0,131,145,0.12) 100%)'
            : 'linear-gradient(135deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0.05) 100%)',
          border: message.isUser ? '0.0625rem solid rgba(255,255,255,0.08)' : '0.0625rem solid rgba(255,255,255,0.06)',
          boxShadow: '0 0.125rem 0.25rem rgba(0,0,0,0.07)',
          fontSize: '1em',
          lineHeight: '1.4'
        }}
      >
        {/* The e2e scenarios read a reply as the element right after this label, so the body stays there. */}
        <div
          style={{
            marginBottom: '0.125rem',
            fontSize: '0.75em',
            opacity: 0.7,
            // Keeps the bubble wide enough for the Report button beside the label.
            paddingRight: canReport ? '5rem' : 0
          }}
        >
          {message.isUser ? 'You' : characterName}
        </div>
        {message.reported ? (
          <div data-chat-hidden style={{ color: 'var(--muted-foreground)', fontStyle: 'italic' }}>
            You reported this reply, so it is hidden.
          </div>
        ) : (
          <div data-chat-text>{message.text}</div>
        )}
        {canReport && (
          <button
            type="button"
            onClick={onReport}
            aria-label="Report this reply"
            style={{
              // In the corner, level with the label: a thumb-sized target that adds no height.
              position: 'absolute',
              top: 0,
              right: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              padding: '0.5rem 0.75rem',
              background: 'transparent',
              border: 'none',
              color: 'var(--muted-foreground)',
              fontFamily: 'inherit',
              fontSize: '0.75em',
              lineHeight: 'inherit',
              cursor: 'pointer'
            }}
          >
            <Flag size={12} aria-hidden />
            Report
          </button>
        )}
      </div>
    </div>
  )
}
