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
        breath: expect.stringContaining('not connected'),
        notice: true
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
        breath: expect.stringContaining('will not use a scripted answer'),
        notice: true
      })
    )
  })
})

describe('useLLMService cancel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const aborted = () => new DOMException('aborted', 'AbortError')

  /**
   * A server that never answers, or sends its headers and then nothing. Each request records its signal and
   * rejects on abort, as fetch does.
   */
  function silentServer(headers: boolean) {
    const signals: Array<AbortSignal | undefined> = []
    vi.stubGlobal('fetch', (_url: unknown, init?: RequestInit) => {
      const signal = init?.signal ?? undefined
      signals.push(signal)
      if (!headers) {
        return new Promise<Response>((_resolve, reject) => signal?.addEventListener('abort', () => reject(aborted())))
      }
      const body = new ReadableStream({
        start(controller) {
          signal?.addEventListener('abort', () => controller.error(aborted()))
        }
      })
      return Promise.resolve(new Response(body))
    })
    return signals
  }

  const configs = {
    proxy: { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: '/api/chat' },
    ollama: { llm_provider: 'ollama', activation_state: 'chat-only', ollama_url: 'http://localhost:11434', ollama_model: 'm' },
    openai: {
      llm_provider: 'openai',
      activation_state: 'chat-only',
      openai_api_url: 'http://localhost:9/v1/chat/completions',
      openai_api_key: 'test-key',
      openai_model: 'm'
    }
  } as const

  const cases = [
    ['proxy', false],
    ['proxy', true],
    // The Ollama client's own abort() only reaches a request whose headers have arrived.
    ['ollama', false],
    ['ollama', true],
    ['openai', false]
  ] as const

  it.each(cases)('aborts the %s request (headers sent: %s) and says nothing about it', async (provider, headers) => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const signals = silentServer(headers)
    const onResponse = vi.fn()
    const onStatus = vi.fn()
    const config = configs[provider]
    const { result } = renderHook(() => useLLMService({ config, onStatus, onResponse }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
    })

    let turn!: Promise<void>
    await act(async () => {
      turn = result.current.actions.processUserInput({ ...request, interrupt: Date.now() }) as unknown as Promise<void>
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    await act(async () => {
      result.current.actions.cancel()
      await Promise.race([turn, new Promise((resolve) => setTimeout(resolve, 500))])
    })

    expect(signals).toHaveLength(1)
    expect(signals[0]?.aborted).toBe(true)
    expect(onResponse).not.toHaveBeenCalled()
    expect(onStatus).not.toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
    expect(result.current.state.thinking).toBe(false)
    expect(result.current.state.messages.slice(1)).toEqual([{ role: 'user', content: 'hello companion' }])
  })

  it('does nothing when no turn is in flight', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const { result } = renderHook(() => useLLMService({ config: { llm_provider: 'proxy', activation_state: 'chat-only' } }))
    expect(() => result.current.actions.cancel()).not.toThrow()
  })
})

describe('useLLMService superseded turn', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('says nothing more for a turn a newer one replaced, and does not report its backend as unreachable', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const streams: ReadableStreamDefaultController<Uint8Array>[] = []
    vi.stubGlobal('fetch', (_url: unknown, init?: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          streams.push(controller)
          init?.signal?.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')))
        }
      })
      return Promise.resolve(new Response(body))
    })
    const send = async (index: number, content: string) => {
      await act(async () => {
        try {
          streams[index].enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ type: 'chunk', content })}\n\n`))
        } catch {
          // The request was aborted.
        }
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
    }
    const onResponse = vi.fn()
    const onStatus = vi.fn()
    const config = { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: '/api/chat' } as const
    const { result } = renderHook(() => useLLMService({ config, onStatus, onResponse }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
    })

    await act(async () => {
      void result.current.actions.processUserInput({ ...request, interrupt: 1000 })
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    await act(async () => {
      void result.current.actions.processUserInput({ ...request, text: 'something else', interrupt: 2000 })
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    await send(0, 'A late piece of the first reply, long enough.')
    await send(0, ' More of it.')

    expect(onResponse).not.toHaveBeenCalled()
    expect(onStatus).not.toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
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
