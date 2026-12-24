import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AvatarState } from '../../components/scene/avatar/avatarState'
import { CAST } from '../characters'
import { useConversationService } from './useConversationService'

const chosen = AvatarState.get()
afterEach(() => {
  vi.restoreAllMocks()
  AvatarState.set(chosen)
})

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

  it('puts what follows a reply that trails off in a message of its own', () => {
    const { result } = renderHook(() => useConversationService())
    const { streamMessage, addMessage } = result.current.actions

    act(() => streamMessage('Well', false))
    act(() => streamMessage(', you see...', true))
    act(() => addMessage('Go on', true))
    act(() => streamMessage('It rained.', true))

    const { messages, messageMap } = result.current.state
    expect(messages.map((id) => messageMap[id].text)).toEqual(['Well, you see...', 'Go on', 'It rained.'])
  })

  it('shows no message for a reply without words', () => {
    const { result } = renderHook(() => useConversationService())

    act(() => result.current.actions.streamMessage('', false))
    act(() => result.current.actions.streamMessage('', true))

    expect(result.current.state.messages).toEqual([])
  })

  it('leaves a reply to whoever began it, when another avatar is chosen', () => {
    const { result } = renderHook(() => useConversationService())
    const { streamMessage, addMessage } = result.current.actions
    const [maya, theo] = ['Maya', 'Theo'].map((name) => CAST.find((character) => character.name === name)!)
    const choose = (who: typeof maya) => AvatarState.set((now) => ({ ...now, selectedModel: who.source }))

    choose(maya)
    act(() => streamMessage('I’m', false))
    choose(theo)
    act(() => streamMessage(' Maya.', true))
    act(() => addMessage('And you?', true))
    act(() => streamMessage('Theo.', true))

    const { messages, messageMap } = result.current.state
    expect(messages.map((id) => messageMap[id].by)).toEqual(['Maya', undefined, 'Theo'])
  })

  it("marks the app's own notices, and no replies", () => {
    const { result } = renderHook(() => useConversationService())

    act(() => result.current.actions.streamMessage('Sure', true))
    act(() => result.current.actions.streamMessage('Not sent.', true, true))

    const { messages, messageMap } = result.current.state
    expect(messages.map((id) => Boolean(messageMap[id].notice))).toEqual([false, true])
  })
})
