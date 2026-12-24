import { Flag } from 'lucide-react'

interface ChatBubbleProps {
  /** The avatar that is there now, for a reply that does not say whose it is. */
  characterName?: string
  message: {
    id: string
    text: string
    isUser: boolean
    by?: string
    reported?: boolean
    notice?: boolean
  }
  /** Given, a reply offers a Report button. The person's own messages and the app's notices never do. */
  onReport?: () => void
}

export const ChatBubble = ({ message, onReport, characterName = 'Avatar' }: ChatBubbleProps) => {
  const canReport = !message.isUser && !message.reported && !message.notice && Boolean(onReport)
  const speaker = message.isUser ? 'You' : (message.by ?? characterName)

  return (
    // data-chat-message and data-chat-text are what the e2e suite reads a conversation by
    // (tests/agent.spec.ts); the bubbles have no other stable hook.
    <div className="chat-bubble" data-chat-message={message.isUser ? 'user' : 'assistant'}>
      <span aria-hidden>{speaker.charAt(0)}</span>
      <div>
        {/* The e2e scenarios read a reply as the element right after this label, so the body stays there. */}
        <strong>{speaker}</strong>
        {message.reported ? (
          <div data-chat-hidden>You reported this reply, so it is hidden.</div>
        ) : (
          <div data-chat-text>{message.text}</div>
        )}
        {canReport && (
          <button type="button" onClick={onReport} aria-label="Report this reply">
            <Flag size={12} aria-hidden />
            Report
          </button>
        )}
      </div>
    </div>
  )
}
