import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useConversationService } from './useConversationService'

afterEach(() => vi.restoreAllMocks())

describe('useConversationService', () => {
  it('keeps messages added in the same millisecond apart', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000)
    const { result } = renderHook(() => useConversationService())

    act(() => {
      result.current.actions.addMessage('set a timer', true)
      result.current.actions.addMessage('please', true)
      result.current.actions.streamMessage('Sure', true)
    })

    const { messages } = result.current.state
    expect(new Set(messages).size).toBe(3)
    expect(messages.map((id) => result.current.actions.getMessagebyId(id).text)).toEqual(['set a timer', 'please', 'Sure'])
  })

  it("marks the app's own notices, and no replies", () => {
    const { result } = renderHook(() => useConversationService())

    act(() => result.current.actions.streamMessage('Sure', true))
    act(() => result.current.actions.streamMessage('Not sent.', true, true))

    const { messages, messageMap } = result.current.state
    expect(messages.map((id) => Boolean(messageMap[id].notice))).toEqual([false, true])
  })
})
