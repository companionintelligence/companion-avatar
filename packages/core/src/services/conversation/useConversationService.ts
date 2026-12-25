import { useSimpleStore } from '@hexafield/simple-store/react'
import { useCallback, useMemo } from 'react'

import { AvatarState } from '../../components/scene/avatar/avatarState'
import { characterName } from '../characters'
import type { ConversationMessage, ConversationState } from './conversationType'
import { initialConversationState } from './conversationType'

// A message is kept under its id, and two can be added in the same millisecond, so each id is higher
// than the last.
let lastId = 0
const nextId = () => String((lastId = Math.max(Date.now(), lastId + 1)))
const speaker = () => characterName(AvatarState.get().selectedModel)

export const useConversationService = () => {
  const [state, setState] = useSimpleStore<ConversationState>(() => initialConversationState)

  const addMessage = useCallback(
    (text: string, isUser: boolean) => {
      const newMessage: ConversationMessage = {
        id: nextId(),
        text,
        isUser,
        ...(isUser ? {} : { by: speaker() }),
        timestamp: Date.now()
      }
      
      setState((prev) => ({
        ...prev,
        messages: [...prev.messages, newMessage.id],
        messageMap: { ...prev.messageMap, [newMessage.id]: newMessage },
        lastAgentResponseId: isUser ? prev.lastAgentResponseId : newMessage.id,
        lastUserMessageId: !isUser ? prev.lastUserMessageId : newMessage.id
      }))
    },  
    [setState]
  )

  const streamMessage = useCallback(
    (fragment: string, finished: boolean, notice?: boolean) => {
      setState((prev) => {
        const open = prev.messageMap[prev.openResponseId]
        if (open) {
          const text = open.text.slice(0, -3) + fragment + (finished ? '' : '...')
          return {
            ...prev,
            messageMap: { ...prev.messageMap, [open.id]: { ...open, text } },
            openResponseId: finished ? '' : open.id
          }
        } else {
          // No message is open, and there is nothing to put in one.
          if (!fragment) return prev
          // Add new message
          const newMessage: ConversationMessage = {
            id: nextId(),
            text: fragment + (finished ? '' : '...'),
            isUser: false,
            by: speaker(),
            timestamp: Date.now(),
            ...(notice ? { notice } : {})
          }
          return {  ...prev,
            messages: [...prev.messages, newMessage.id],
            messageMap: { ...prev.messageMap, [newMessage.id]: newMessage },
            openResponseId: finished ? '' : newMessage.id,
            lastAgentResponseId: newMessage.id,
            lastUserMessageId: prev.lastUserMessageId
          }
        }
      })
    },
    [setState]
  )

  const markReported = useCallback(
    (id: string) => {
      setState((prev) => {
        const message = prev.messageMap[id]
        if (!message) return prev
        return { ...prev, messageMap: { ...prev.messageMap, [id]: { ...message, reported: true } } }
      })
    },
    [setState]
  )

  const clearAllMessages = useCallback(() => {
    setState(initialConversationState)
  }, [setState])

  const getMessagebyId = useCallback((id: string) => {
    return state.messageMap[id]
  }, [state.messageMap])

  const actions = useMemo(
    () => ({
      addMessage,
      streamMessage,
      markReported,
      clearAllMessages,
      getMessagebyId
    }),
    [addMessage, streamMessage, markReported, clearAllMessages, getMessagebyId]
  )

  return useMemo(
    () => ({
      state,
      actions
    }),
    [state, actions]
  )
}
