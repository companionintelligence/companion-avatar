import { afterEach, describe, expect, it, vi } from 'vitest'

import { ConversationStatusState, expectMoreSpeech, setConversationStatus } from './conversationStatus'

describe('conversation status', () => {
  it('starts idle', () => {
    setConversationStatus('idle')
    expect(ConversationStatusState.get().status).toBe('idle')
  })

  it('carries the states the dynamics engine actually branches on', () => {
    // listening / thinking were unreachable before: the avatar was only ever told
    // 'speaking' or 'idle', so the lean, the attentive brows, the gaze aversion
    // and the elevated blink rate were all dead code.
    for (const status of ['listening', 'thinking', 'speaking', 'loading', 'idle'] as const) {
      setConversationStatus(status)
      expect(ConversationStatusState.get().status).toBe(status)
    }
  })

  it('does not churn the store when the status is unchanged', () => {
    setConversationStatus('idle')
    let notifications = 0
    const unsubscribe = ConversationStatusState.subscribe(() => notifications++)
    setConversationStatus('idle')
    setConversationStatus('idle')
    unsubscribe?.()
    expect(notifications).toBe(0)
  })

  describe('in a silence between two pieces of a reply', () => {
    const status = () => ConversationStatusState.get().status
    afterEach(() => {
      expectMoreSpeech(false)
      vi.useRealTimers()
    })

    it('is still speaking until the reply is complete', () => {
      setConversationStatus('speaking')
      expectMoreSpeech(true)
      setConversationStatus('idle')
      expect(status()).toBe('speaking')
      expectMoreSpeech(false)
      setConversationStatus('idle')
      expect(status()).toBe('idle')
    })

    it('does not wait for ever for a server that says no more', () => {
      vi.useFakeTimers()
      setConversationStatus('speaking')
      expectMoreSpeech(true)
      vi.advanceTimersByTime(60_000)
      setConversationStatus('idle')
      expect(status()).toBe('idle')
    })

    it('does not begin to speak before there is a sound', () => {
      setConversationStatus('thinking')
      expectMoreSpeech(true)
      setConversationStatus('idle')
      expect(status()).toBe('idle')
    })
  })
})
