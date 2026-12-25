import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { LLMSettingsState } from '../../config/settingsStore'
import { TalkStore, type TalkState } from '../talk/talkService'
import type { LLMProvider } from './config/llmConfig'
import { useModelAnswers } from './useModelAnswers'

const provider = (llm_provider: LLMProvider) => LLMSettingsState.set((prev) => ({ ...prev, llm_provider }))
const talk = (state: TalkState) => TalkStore.set({ state, reason: null })

const before = LLMSettingsState.get()
beforeEach(() => talk('idle'))
afterEach(() => {
  LLMSettingsState.set(before)
  talk('idle')
})

describe('useModelAnswers', () => {
  it.each<LLMProvider>(['proxy', 'ollama', 'openai', 'mlc'])('is true when %s answers', (name) => {
    provider(name)
    expect(renderHook(() => useModelAnswers()).result.current).toBe(true)
  })

  it('is false in the scripted demo, and follows a change in Settings', () => {
    provider('script')
    const { result } = renderHook(() => useModelAnswers())
    expect(result.current).toBe(false)
    act(() => provider('proxy'))
    expect(result.current).toBe(true)
    act(() => provider('script'))
    expect(result.current).toBe(false)
  })

  it('is true for a live talk out of the scripted demo, from its start to its end', () => {
    provider('script')
    const { result } = renderHook(() => useModelAnswers())
    act(() => talk('connecting'))
    expect(result.current).toBe(true)
    act(() => talk('live'))
    expect(result.current).toBe(true)
    act(() => talk('ended'))
    expect(result.current).toBe(false)
    act(() => talk('error'))
    expect(result.current).toBe(false)
  })
})
