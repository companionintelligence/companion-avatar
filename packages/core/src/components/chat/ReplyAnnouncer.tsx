import type { ConversationState } from '../../services/conversation/conversationType'

interface ReplyAnnouncerProps {
  characterName?: string
  conversation: Pick<ConversationState, 'messages' | 'messageMap' | 'openResponseId'>
}

/**
 * Has a screen reader read each reply out, once and whole. The captions cannot do that: they have a reply by the
 * sentence and the visitor's own words by the word. A live region is only read out when it was there before its text,
 * so this one always is. It is a log, of which only what is added is read, because two replies may come at once.
 */
export function ReplyAnnouncer({ characterName = 'Avatar', conversation }: ReplyAnnouncerProps) {
  const { messages, messageMap, openResponseId } = conversation
  const asked = messages.map((id) => messageMap[id]?.isUser).lastIndexOf(true)
  const replies = messages.slice(asked + 1).map((id) => messageMap[id])
  return (
    <div role="log" className="visually-hidden">
      {replies.map(
        (reply) =>
          reply &&
          !reply.reported &&
          reply.id !== openResponseId && <p key={reply.id}>{`${reply.by ?? characterName}: ${reply.text}`}</p>
      )}
    </div>
  )
}
