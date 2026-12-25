import type { ConversationMessage } from '../services/conversation/conversationType'
import type { EmotionType, PerformanceData } from '../services/emote/emoteTypes'
import { detectEmotionFromText } from './emotionIntegration'

/**
 * The look that goes with a reply. `written` is the feeling a scripted line came with, which its words may not show.
 */
export const createReactionFromMessage = (
  message: ConversationMessage,
  messageIndex: number = 0,
  written?: EmotionType
): PerformanceData => ({
  emotion: written ?? detectEmotionFromText(message.text),
  bcounter: messageIndex,
  whisper: message.visemeData as PerformanceData['whisper']
})

export const reactionIntegrationService = { createReactionFromMessage }
