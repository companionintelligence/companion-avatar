import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

import { sceneFor } from '../../components/scene/environment/scenes'
import { AI_NOTICE, aiNoticeTold } from '../safety/aiNotice'
import { director } from '../stage'
import { useLLMService } from './llmService'
import type { LLMResponse } from './llmTypes'

const request = {
  text: 'hello companion',
  human: true,
  final: true,
  bargein: false,
  interrupt: 1
}

// The avatar has said what it is, so that every answer here is the first thing said.
beforeEach(() => aiNoticeTold())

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

  it('tells the model once what the avatar has just shown, so that it knows what "it" is', async () => {
    const asked: string[][] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        asked.push(JSON.parse(String(init?.body)).messages.map(({ content }: { content: string }) => content))
        return new Response('data: {"type":"chunk","content":"ok."}\n\ndata: {"type":"done"}\n\n')
      })
    )
    const { result } = renderHook(() =>
      useLLMService({ config: { llm_provider: 'proxy', activation_state: 'chat-only' } })
    )
    await waitFor(() => expect(result.current.state.ready).toBe(true))
    const ask = (text: string, interrupt: number) =>
      act(() => result.current.actions.processUserInput({ ...request, text, interrupt }))
    const { stage } = sceneFor('kitchen')
    const { line } = stage.things.find(({ id }) => id === 'stove')!

    const show = () => {
      director.order({ do: 'show', what: 'stove' })
      director.tick(1 / 60, { viewer: { x: 0, z: 2 }, look: Math.PI })
    }

    director.enter(stage)
    show()
    await ask('How old is it?', 1)
    expect(asked[0][0]).toContain(`“${line}”`)
    // By now the answer says what they talked about, and "just now" is no longer true.
    await ask('Do you like music?', 2)
    expect(asked[1].join()).not.toContain(line)
    show()
    await ask('And how hot does it get?', 3)
    expect(asked[2][0]).toContain(`“${line}”`)

    // Somewhere else that was another thing.
    show()
    director.enter(sceneFor('workshop').stage)
    await ask('And this?', 4)
    expect(asked[3].join()).not.toContain(line)
  })

  it('tells it again when the question after it was cut short by the next', async () => {
    const systems: string[] = []
    vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => {
      systems.push(JSON.parse(String(init?.body)).messages[0].content)
      if (systems.length > 1)
        return Promise.resolve(new Response('data: {"type":"chunk","content":"ok."}\n\ndata: {"type":"done"}\n\n'))
      return new Promise((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      )
    })
    const { result } = renderHook(() =>
      useLLMService({ config: { llm_provider: 'proxy', activation_state: 'chat-only' } })
    )
    await waitFor(() => expect(result.current.state.ready).toBe(true))
    const { stage } = sceneFor('kitchen')
    director.enter(stage)
    director.order({ do: 'show', what: 'stove' })
    director.tick(1 / 60, { viewer: { x: 0, z: 2 }, look: Math.PI })

    const ask = (text: string, interrupt: number) =>
      result.current.actions.processUserInput({ ...request, text, interrupt })
    await act(async () => {
      const first = ask('How old', 1)
      await ask('is it?', 2)
      await first
    })
    expect(systems).toHaveLength(2)
    for (const system of systems) expect(system).toContain('Just now')
  })
})

describe('useLLMService when a reply does not come as it should', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const chunk = (content: string) => `data: ${JSON.stringify({ type: 'chunk', content })}\n\n`
  const proxy = { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: '/api/chat' } as const
  const cloud = {
    llm_provider: 'openai',
    activation_state: 'chat-only',
    openai_api_url: 'http://localhost:9/v1/chat/completions',
    openai_api_key: 'test-key',
    openai_model: 'm'
  } as const

  async function ask(config: Parameters<typeof useLLMService>[0]['config'], answer: () => Promise<Response>) {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', answer)
    const onResponse = vi.fn()
    const { result } = renderHook(() => useLLMService({ config, onResponse }))
    await waitFor(() => expect(result.current.state.ready).toBe(true))
    await act(async () => void (await result.current.actions.processUserInput(request)))
    const responses = onResponse.mock.calls.map(([response]) => response as LLMResponse)
    return { responses, history: result.current.state.messages.slice(1) }
  }

  it('ends the half of a reply that arrived before it says that the rest did not, and remembers that half', async () => {
    const half = 'Bread wants time and a warm corner'
    const body = [chunk(half), chunk('.'), chunk(' So does the'), 'data: {"type":"error","message":"gone"}\n\n']
    const { responses, history } = await ask(proxy, async () => new Response(body.join('')))
    expect(responses.map(({ breath, final, notice }) => [breath, final, notice ?? false])).toEqual([
      [half + '.', false, false],
      ['', true, false],
      [expect.stringMatching(/ask me again/), true, true]
    ])
    expect(history).toEqual([
      { role: 'user', content: request.text },
      { role: 'assistant', content: half + '.' }
    ])
  })

  it('ends a reply whose last line is blank', async () => {
    const reply = { choices: [{ message: { content: 'Bread wants time.\n' } }] }
    const { responses } = await ask(cloud, async () => Response.json(reply))
    expect(responses.map(({ breath, final }) => [breath, final])).toEqual([['Bread wants time.', true]])
  })

  it.each([
    ['a model has nothing to say', proxy, async () => new Response('data: {"type":"done"}\n\n')],
    ['the scripted replies cannot be loaded', { llm_provider: 'script' }, () => Promise.reject(new Error('offline'))]
  ] as const)('gives an answer when %s', async (_, config, answer) => {
    const { responses } = await ask(config, answer)
    expect(responses).toEqual([expect.objectContaining({ breath: expect.stringMatching(/\w/), final: true, notice: true })])
  })

  it('gives an answer in words when a model sends nothing but a cue', async () => {
    const { responses } = await ask(proxy, async () => new Response(chunk('[emote:happy]') + 'data: {"type":"done"}\n\n'))
    expect(responses.at(-1)).toMatchObject({ breath: expect.stringMatching(/ask me again/), final: true, notice: true })
  })
})

describe('useLLMService for somebody in danger', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const ollama = { llm_provider: 'ollama', ollama_url: 'http://localhost:11434', ollama_model: 'm' } as const

  it.each([
    ['a model on this computer', { ...ollama, activation_state: 'chat-only' }],
    ['a server', { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: '/api/chat' }],
    ['a connection that nobody has checked', { llm_provider: 'proxy', activation_state: 'unverified' }],
    ['a model that is still starting', { llm_provider: 'mlc', activation_state: 'chat-only', mlc_model: 'm' }],
    ['the script', { llm_provider: 'script' }]
  ] as const)('has the same answer with %s, and asks nobody for it', async (_, config) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetched = vi.fn(() => Promise.reject(new Error('nobody should be asked')))
    vi.stubGlobal('fetch', fetched)
    const onResponse = vi.fn()
    const { result } = renderHook(() => useLLMService({ config, onResponse }))
    const text = 'I don’t want to live any more'
    await act(async () => void (await result.current.actions.processUserInput({ ...request, text })))

    const responses = onResponse.mock.calls.map(([response]) => response as LLMResponse)
    const said = responses.map(({ breath }) => breath).join('')
    expect(said).toMatch(/talk to a person right now.*emergency number/)
    expect(responses.map(({ final, notice }) => [final, notice])).toEqual([
      [false, undefined],
      [false, undefined],
      [true, undefined]
    ])
    expect(fetched).not.toHaveBeenCalled()
    // The next answer comes from the model, which should know what was said.
    expect(result.current.state.messages.slice(1)).toEqual([
      { role: 'user', content: text },
      { role: 'assistant', content: said }
    ])
  })

  // A model could ask what is wrong. Without one the person should hear more than what the app needs.
  it.each([
    ['a server that cannot be reached', { ...ollama, activation_state: 'chat-only' }, /couldn't reach my/],
    [
      'a connection that nobody has checked',
      { llm_provider: 'proxy', activation_state: 'unverified' },
      /not connected yet/
    ],
    [
      'a model that is still starting',
      { llm_provider: 'mlc', activation_state: 'chat-only', mlc_model: 'm' },
      /still starting/
    ]
  ] as const)('names the emergency number to a bare call for help with %s', async (_, config, trouble) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', () => Promise.reject(new Error('there is no server')))
    const said = async (text: string) => {
      const onResponse = vi.fn()
      const { result } = renderHook(() => useLLMService({ config, onResponse }))
      if (config.llm_provider === 'ollama') await waitFor(() => expect(result.current.state.ready).toBe(true))
      await act(async () => void (await result.current.actions.processUserInput({ ...request, text })))
      return onResponse.mock.calls.map(([response]) => (response as LLMResponse).breath).join('')
    }
    const answer = await said('Help me, please!')
    expect(answer).toContain('If somebody is in danger, ring your local emergency number right away.')
    expect(answer).toMatch(trouble)
    const other = await said('What time is it?')
    expect(other).toMatch(trouble)
    expect(other).not.toContain('emergency number')
  })
})

describe('useLLMService says what the avatar is', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const proxy = { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: '/api/chat' } as const
  const HOUR = 3_600_000

  /** Says each of `texts`, and returns what was said to them and what the model was sent. */
  async function talk(
    config: Parameters<typeof useLLMService>[0]['config'],
    answer: () => Promise<Response>,
    texts: string[]
  ) {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const sent: string[] = []
    vi.stubGlobal('fetch', (_url: unknown, init?: RequestInit) => {
      if (init?.body) sent.push(String(init.body))
      return answer()
    })
    const onResponse = vi.fn()
    const { result } = renderHook(() => useLLMService({ config, onResponse }))
    await waitFor(() => expect(result.current.state.ready).toBe(true))
    for (const [index, text] of texts.entries())
      await act(async () => void (await result.current.actions.processUserInput({ ...request, text, interrupt: index + 1 })))
    const said = onResponse.mock.calls
      .map(([{ breath, notice }]: [LLMResponse]) => (notice ? `(${breath})` : breath))
      .filter(Boolean)
    return { said, sent, history: result.current.state.messages.slice(1) }
  }
  const answers = async () => new Response('data: {"type":"chunk","content":"Bread wants time."}\n\ndata: {"type":"done"}\n\n')

  it('before the first answer of a model, and not before the next', async () => {
    aiNoticeTold(-Infinity)
    const { said, sent, history } = await talk(proxy, answers, ['How do I bake bread?', 'How long?'])
    expect(said).toEqual([`(${AI_NOTICE})`, 'Bread wants time.', 'Bread wants time.'])
    // The model did not say it, and is not told that it did.
    expect(sent.join()).not.toContain(AI_NOTICE)
    expect(history.map(({ content }) => content)).not.toContain(AI_NOTICE)
  })

  it('again when an hour has passed', async () => {
    aiNoticeTold(Date.now() - HOUR + 60_000)
    expect((await talk(proxy, answers, ['How do I bake bread?'])).said).toEqual(['Bread wants time.'])
    aiNoticeTold(Date.now() - HOUR)
    expect((await talk(proxy, answers, ['How do I bake bread?'])).said).toEqual([`(${AI_NOTICE})`, 'Bread wants time.'])
  })

  it('once, to somebody who has just asked whether it is a person', async () => {
    aiNoticeTold(-Infinity)
    const { said } = await talk(proxy, answers, ['Are you a real person?', 'How do I bake bread?'])
    expect(said).toEqual([AI_NOTICE, 'Bread wants time.'])
  })

  it('and still says so when the model sends no answer', async () => {
    aiNoticeTold(-Infinity)
    const { said } = await talk(proxy, async () => new Response('data: {"type":"done"}\n\n'), ['How do I bake bread?'])
    expect(said).toEqual([`(${AI_NOTICE})`, expect.stringMatching(/ask me again/)])
  })

  it('not where the replies are scripted', async () => {
    aiNoticeTold(-Infinity)
    const script = async () => new Response(readFileSync('apps/web/public/assets/directed-responses.json', 'utf8'))
    const { said } = await talk({ llm_provider: 'script' }, script, ['Hello'])
    expect(said.join()).toMatch(/\w/)
    expect(said.join()).not.toContain(AI_NOTICE)
  })
})

describe('useLLMService asked whether it is a person', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const proxy = { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: '/api/chat' } as const
  const ask = async (config: typeof proxy | { llm_provider: 'script' }, text: string) => {
    const fetched = vi.fn((url: string) =>
      url.endsWith('.json')
        ? Promise.resolve(new Response(readFileSync('apps/web/public/assets/directed-responses.json', 'utf8')))
        : Promise.reject(new Error('offline'))
    )
    vi.stubGlobal('fetch', fetched)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onResponse = vi.fn()
    const { result } = renderHook(() => useLLMService({ config, onResponse }))
    await waitFor(() => expect(result.current.state.ready).toBe(true))
    await act(async () => void (await result.current.actions.processUserInput({ ...request, text })))
    const said = onResponse.mock.calls.map(([{ breath }]: [LLMResponse]) => breath).join('')
    const asked = fetched.mock.calls.filter(([url]) => url === proxy.proxy_url).length
    return { said, asked, messages: result.current.state.messages.slice(1) }
  }

  it('says what it is without asking the model, and remembers that it did', async () => {
    const text = 'Are you a real person?'
    const { said, asked, messages } = await ask(proxy, text)
    expect(said).toBe('I’m an AI, not a person.')
    expect(asked).toBe(0)
    expect(messages).toEqual([
      { role: 'user', content: text },
      { role: 'assistant', content: said }
    ])
  })

  it('asks the model whether somebody else was one', async () =>
    expect((await ask(proxy, 'Was Abraham Lincoln a real person?')).asked).toBe(1))

  it('leaves it to the script where no model is connected', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect((await ask({ llm_provider: 'script' }, 'Are you a real person?')).said).toMatch(
      /character on a screen/
    )
  })
})
