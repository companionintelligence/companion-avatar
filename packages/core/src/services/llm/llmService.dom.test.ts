import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

import { useLLMService } from './llmService'

const request = {
  text: 'hello companion',
  human: true,
  final: true,
  bargein: false,
  interrupt: 1
}

describe('useLLMService activation gate', () => {
  it('does not produce a fallback answer before connection is verified', async () => {
    const onStatus = vi.fn()
    const onResponse = vi.fn()
    const { result } = renderHook(() =>
      useLLMService({
        config: { llm_provider: 'proxy', activation_state: 'unverified' },
        onStatus,
        onResponse
      })
    )

    await act(async () => {
      await result.current.actions.processUserInput(request)
    })

    expect(onStatus).toHaveBeenCalledWith({ color: 'error', text: 'Connection not verified' })
    expect(onResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        activationState: 'unverified',
        breath: expect.stringContaining('not connected')
      })
    )
  })

  it('does not turn a verified but starting model into a scripted answer', async () => {
    const onStatus = vi.fn()
    const onResponse = vi.fn()
    const { result } = renderHook(() =>
      useLLMService({
        config: { llm_provider: 'proxy', activation_state: 'chat-only' },
        onStatus,
        onResponse
      })
    )

    await act(async () => {
      await result.current.actions.processUserInput(request)
    })

    expect(onStatus).toHaveBeenCalledWith({ color: 'error', text: 'Verified connection is not ready' })
    expect(onResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        activationState: 'chat-only',
        breath: expect.stringContaining('will not use a scripted answer')
      })
    )
  })
})

describe('useLLMService with the proxy', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends one conversation id until the history is cleared', async () => {
    const sessionIds: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        sessionIds.push(JSON.parse(String(init?.body)).sessionId)
        return new Response('data: {"type":"chunk","content":"ok."}\n\ndata: {"type":"done"}\n\n')
      })
    )
    const { result } = renderHook(() =>
      useLLMService({ config: { llm_provider: 'proxy', activation_state: 'chat-only' } })
    )
    await waitFor(() => expect(result.current.state.ready).toBe(true))

    const say = (interrupt: number) =>
      act(() => result.current.actions.processUserInput({ ...request, interrupt }))
    await say(1)
    await say(2)
    act(() => result.current.actions.clearHistory())
    await say(3)

    expect(sessionIds).toHaveLength(3)
    expect(sessionIds[0]).toMatch(/^[0-9a-f]{32}$/)
    expect(sessionIds[1]).toBe(sessionIds[0])
    expect(sessionIds[2]).toMatch(/^[0-9a-f]{32}$/)
    expect(sessionIds[2]).not.toBe(sessionIds[0])
  })
})
