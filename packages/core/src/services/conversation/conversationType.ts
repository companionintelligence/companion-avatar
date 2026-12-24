export type ConversationId = string

export interface ConversationMessage {
  id: ConversationId
  text: string
  isUser: boolean
  /** The name of the avatar that said it. It stays theirs when another one is chosen. */
  by?: string
  timestamp: number
  /** The person reported this reply, so the chat no longer shows its words. */
  reported?: boolean
  /** The app's own words (not sent, not reachable), so there is nothing to report. */
  notice?: boolean
  audioData?: ArrayBuffer
  visemeData?: unknown[]
}

export interface ConversationState {
  messageMap: Record<ConversationId, ConversationMessage>
  messages: ConversationId[]
  /** The reply that is still being written. The next piece of it is added there. */
  openResponseId: ConversationId
  lastAgentResponseId: ConversationId
  lastUserMessageId: ConversationId
}

export const initialConversationState: ConversationState = {
  messageMap: {},
  messages: [],
  openResponseId: '',
  lastAgentResponseId: '',
  lastUserMessageId: '',
}
