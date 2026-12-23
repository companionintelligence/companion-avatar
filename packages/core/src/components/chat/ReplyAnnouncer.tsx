import type { ConversationState } from '../../services/conversation/conversationType'

interface ReplyAnnouncerProps {
  characterName?: string
  conversation: Pick<ConversationState, 'messages' | 'messageMap' | 'openResponseId'>
}

/**
 * Has a screen reader read each reply out, once and whole. The captions cannot do that: they have a reply by the
 * sentence and the visitor's own words by the word. A live region is only read out when it was there before its text,
 * so this one always is.
 */
export function ReplyAnnouncer({ characterName = 'Avatar', conversation }: ReplyAnnouncerProps) {
  const { messages, messageMap, openResponseId } = conversation
  const last = messageMap[messages.at(-1) ?? '']
  const complete = last && !last.isUser && !last.reported && last.id !== openResponseId
  return (
    <p role="status" className="visually-hidden">
      {complete && `${characterName}: ${last.text}`}
    </p>
  )
}
