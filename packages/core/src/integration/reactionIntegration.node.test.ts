import { describe, expect, it } from 'vitest'

import type { ConversationMessage } from '../services/conversation/conversationType'
import { createReactionFromMessage } from './reactionIntegration'

const msg = (text: string): ConversationMessage => ({ id: '1', text, isUser: false, timestamp: 0 })

describe('createReactionFromMessage', () => {
  it('takes the look from the words', () => {
    expect(createReactionFromMessage(msg('I am so happy and excited!')).emotion).toBe('happy')
    expect(createReactionFromMessage(msg('the weather is fine today')).emotion).toBe('neutral')
  })

  it('prefers the feeling that a line came with', () => {
    expect(createReactionFromMessage(msg('the weather is fine today'), 0, 'sad').emotion).toBe('sad')
  })

  it('passes the number of the message on', () => {
    expect(createReactionFromMessage(msg('hello there'), 7).bcounter).toBe(7)
  })
})
