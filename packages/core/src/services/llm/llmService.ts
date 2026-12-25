/**
 * LLM Service - Phase 4 Implementation
 *
 * This service provides a comprehensive LLM integration that supports both local and remote models.
 * It's a direct port from the archive/chat/llm.js implementation with modern React/TypeScript patterns.
 *
 * Features:
 * - Local LLM support using Ollama (preferred) or WebLLM fallback
 * - Remote API support (OpenAI, Anthropic, etc.)
 * - Streaming responses with "breath" chunking for TTS integration
 * - Barge-in interruption support: cancel() ends the turn in flight
 * - System prompt management
 * - Conversation context handling
 * - Environment variable configuration
 *
 * Local LLM Priority:
 * 1. Ollama (if VITE_OLLAMA_API_URL is configured)
 * 2. WebLLM (as fallback if Ollama unavailable)
 *
 * Key behaviors matching the archive implementation:
 * - Breaks responses into natural speech chunks (MIN_BREATH_LENGTH)
 * - Supports interrupt timestamps for barge-in
 * - Processes <think> blocks from models like DeepSeek
 * - Maintains conversation history with system prompts
 * - Web worker implementation for local models
 *
 * Integration points:
 * - Connects to local TTS service for speaking responses (remote TTS not yet implemented)
 * - Integrates with chat service for message history
 * - Responds to app config changes (local vs cloud mode)
 * - Provides status callbacks for UI updates
 */

import { useSimpleStore } from '@hexafield/simple-store/react'
import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { llmCloud } from './models/llmCloud'
import { llmDirected } from './models/llmDirected'
import { llmLocal } from './models/llmLocal'
import { llmOllama } from './models/llmOllama'
import { llmProxy } from './models/llmProxy'
import { askToSend, ConsentDeclinedError, consentApplies, serverDestination } from '../consent/remoteConsent'
import { createCueParser } from '../cues/inlineCues'
import { RealRoomState } from '../stage/realRoom'
import { AI_NOTICE, aiNoticeDue, aiNoticeTold } from '../safety/aiNotice'
import { AvatarState, nobodyHere } from '../../components/scene/avatar/avatarState'
import { characterName } from '../characters'
import { defaultLLMConfig, type LLMConfig, AVAILABLE_LOCAL_MODELS } from './config/llmConfig'
import { toldHere } from './config/guide'
import { honestReply } from './config/honestReply'
import { getSystemPrompt, reminder } from './config/systemPrompt'
import { unclearReply, urgentReply } from './config/urgentReply'
import type { LLMStatusUpdate, LLMResponse, LLMState, LLMPerformRequest } from './llmTypes'

// Pick a conservative default model for low-memory devices
function pickConservativeLocalModel(cfg: LLMConfig): string {

  const deviceMemoryGb = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4
  // Prefer the smallest model on <=4GB, modest model on <=8GB
  if (deviceMemoryGb <= 4) return 'SmolLM2-360M-Instruct-q4f16_1-MLC'
  if (deviceMemoryGb <= 8) return 'gemma-2-2b-it-q4f16_1-MLC'
  // Fall back to configured model or a reasonable mid-size
  return cfg.mlc_model || 'Llama-3.2-3B-Instruct-q4f16_1-MLC'
}

// A random id for one conversation. Not crypto.randomUUID, which a page served over plain HTTP does not have, as on
// an appliance reached by its LAN address.
function newConversationId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Where a turn is sent, or null for the providers that run in the app. */
function chatServerUrl(config: LLMConfig): string | null {
  if (config.llm_provider === 'proxy') return config.proxy_url || '/api/chat'
  if (config.llm_provider === 'ollama' && config.ollama_model) {
    const host = config.ollama_url?.trim()
    // The Ollama client adds http:// to a bare host:port.
    return host ? (host.includes('://') ? host : `http://${host}`) : null
  }
  if (config.llm_provider === 'openai' && config.openai_api_key && config.openai_model) {
    return config.openai_api_url || null
  }
  return null
}

/** Said when a model has nothing to say, or none could be asked: nobody is left without an answer. */
const NO_ANSWER = 'I have no answer just now. Please ask me again.'

type LLMServiceProps = {
  config?: Partial<LLMConfig>
  onStatus?: (update: LLMStatusUpdate) => void
  onResponse?: (response: LLMResponse) => void
}

export const useLLMService = ({ config: configPartial = {}, onStatus, onResponse }: LLMServiceProps) => {
  const config = useMemo(() => ({ ...defaultLLMConfig, ...configPartial }), [configPartial])
  const realRoom = useSimpleStore(RealRoomState)[0].state !== 'off'
  const unseen = nobodyHere(useSimpleStore(AvatarState)[0])
  const systemPrompt = useMemo(
    () => getSystemPrompt(config.personality, config.avatar, realRoom, unseen),
    [config.personality, config.avatar, realRoom, unseen]
  )
  const [state, setState] = useState<LLMState>({
    messages: [{ role: 'system', content: systemPrompt }],
    thinking: false,
    ready: false,
    loading: false,
    selectedModel: pickConservativeLocalModel(config),
    engine: null,
    _latest_interrupt: 0
  })

  const initializedRef = useRef(false)

  // The conversation the history in `state.messages` belongs to. Made at its first turn and dropped with the history.
  const conversationIdRef = useRef('')

  // What the avatar told as it moved, once a question after it was answered. From then on it is no news to the model.
  const remindedOfRef = useRef<ReturnType<typeof toldHere>>(undefined)

  const serverUrl = chatServerUrl(config)

  // Live "newest turn" marker. Adapters receive a getter over this ref (not a copy),
  // so an in-flight stream from a previous turn observes the latest interrupt and
  // self-cancels. Passing request.interrupt by value made the guard compare a number
  // to itself, so a new user turn never stopped the previous turn's network stream.
  const latestInterruptRef = useRef(0)
  const getLatestInterrupt = useCallback(() => latestInterruptRef.current, [])

  // The history, current as soon as it changes: a turn cancelled to make way for the next one is in the
  // next one's request, which is built before React has rendered again.
  const messagesRef = useRef(state.messages)
  const setMessages = useCallback((messages: LLMState['messages']) => {
    messagesRef.current = messages
    setState((prev) => ({ ...prev, messages }))
  }, [])

  // A style change updates the system message while preserving the current conversation.
  useEffect(() => {
    const current = messagesRef.current
    if (current[0]?.role === 'system' && current[0].content === systemPrompt) return
    const history = current.filter((message) => message.role !== 'system')
    setMessages([{ role: 'system', content: systemPrompt }, ...history])
  }, [setMessages, systemPrompt])

  // The turn in flight. Aborting it ends its request, and nothing it produces afterwards gets out.
  // `record` is set while its exchange is still to be written to the history.
  const turnRef = useRef<{
    controller: AbortController
    record?: () => void
    interruptEngine?: () => void
  } | null>(null)

  const cancel = useCallback(() => {
    const turn = turnRef.current
    if (!turn) return
    turnRef.current = null
    // The adapters also compare interrupt numbers between chunks, so move that marker past the turn.
    latestInterruptRef.current = Math.max(Date.now(), latestInterruptRef.current + 1)
    turn.controller.abort()
    turn.interruptEngine?.()
    turn.record?.()
    setState((prev) => (prev.thinking ? { ...prev, thinking: false } : prev))
  }, [])

  const processThinkBlocks = useCallback((input: string) => {
    const thinkBlocks: string[] = []

    const cleanedResponse = input.replace(/<think>(.*?)<\/think>/gs, (_, content) => {
      thinkBlocks.push(content.trim())
      return ''
    })

    return { cleanedResponse, thinkBlocks }
  }, [])

  const load = useCallback(async () => {
    if (config.llm_provider !== 'mlc' || !config.mlc_model) return
    if (state.loading) return

    setState((prev) => ({ ...prev, loading: true }))

    try {
      // Guard: require WebGPU support
      const hasWebGPU = typeof (navigator as unknown as { gpu?: unknown }).gpu !== 'undefined'
      if (!hasWebGPU) {
        console.warn('LLM: WebGPU not available, skipping local model load and using fallback responses')
        setState((prev) => ({ ...prev, loading: false, ready: false, engine: null }))
        if (onStatus) {
          onStatus({ color: 'error', text: 'WebGPU not available; using fallback responses' })
        }
        return
      }

      // Choose a safe model for the current device unless explicitly overridden
      const modelToLoad = pickConservativeLocalModel(config)
      const safeModel = AVAILABLE_LOCAL_MODELS.includes(modelToLoad) ? modelToLoad : pickConservativeLocalModel(config)
      
      setState((prev) => ({ ...prev, selectedModel: safeModel }))
      
      const initProgressCallback = (status: { text: string }) => {
        if (onStatus) {
          onStatus({
            color: state.ready ? 'ready' : 'loading',
            text: status.text
          })
        }
      }

      const completed = (engine: unknown) => {
        setState((prev) => ({
          ...prev,
          engine: engine as WebWorkerMLCEngine,
          ready: true,
          loading: false
        }))

        if (onStatus) {
          onStatus({
            color: 'ready',
            text: 'Ready'
          })
        }
      }

      if (onStatus) {
        onStatus({
          color: state.ready ? 'ready' : 'loading',
          text: `Loading local model ${safeModel}`
        })
      }

      // The engine runs in a worker. Vite bundles webllm.worker.ts with @mlc-ai/web-llm, and the browser
      // loads it from the app's own origin.
      const worker = new Worker(new URL('./webllm.worker.ts', import.meta.url), { type: 'module' })

      const webllm = await import('@mlc-ai/web-llm')
      const engine = await webllm.CreateWebWorkerMLCEngine(worker, safeModel, { initProgressCallback })

      completed(engine)
    } catch (err) {
      console.error('LLM - worker fetch error', err)
      setState((prev) => ({ ...prev, loading: false }))

      if (onStatus) {
        onStatus({
          color: 'error',
          text: 'Failed to load model'
        })
      }
    }
  }, [config.llm_provider, config.mlc_model, state.loading, state.ready, onStatus])

  // Initialize function that starts loading the LLM
  const initialize = useCallback(async () => {
    if (initializedRef.current) return
    initializedRef.current = true

    // Determine which mode to use and set ready state
    if (config.llm_provider === 'script') {
      setState((prev) => ({ ...prev, ready: true }))
    } else if (config.llm_provider === 'proxy') {
      // Same-origin BFF; ready immediately (server resolves the upstream).
      setState((prev) => ({ ...prev, ready: true }))
    } else if (config.llm_provider === 'ollama' && config.ollama_url) {
      setState((prev) => ({ ...prev, ready: true }))
    } else if (config.llm_provider === 'mlc' && config.mlc_model) {
      await load()
    } else if (
      config.llm_provider === 'openai' &&
      config.openai_api_key &&
      config.openai_api_url &&
      config.openai_model
    ) {
      setState((prev) => ({ ...prev, ready: true }))
    }
  }, [
    config.llm_provider,
    config.mlc_model,
    config.ollama_url,
    config.openai_api_key,
    config.openai_api_url,
    config.openai_model,
    config.proxy_url,
    load
  ])

  // Auto-initialize when the service is created
  useEffect(() => {
    // Small delay to ensure the service is fully mounted
    const timer = setTimeout(() => {
      initialize()
    }, 100)

    return () => clearTimeout(timer)
  }, [initialize])

  const processUserInput = useCallback(
    async (request: LLMPerformRequest) => {
      if (!request.final) return

      const text = request.text?.trim()
      if (!text || !text.length) return

      // A new turn replaces the one in flight. Publish this one as the newest interrupt BEFORE dispatching.
      cancel()
      const turn: NonNullable<typeof turnRef.current> = { controller: new AbortController() }
      turnRef.current = turn
      const { signal } = turn.controller
      latestInterruptRef.current = request.interrupt
      // Tells the page that something new is being answered (turnEvents), also when the last answer was still coming.
      setState((prev) => ({ ...prev, _latest_interrupt: request.interrupt }))

      const activationState = config.activation_state
      // The reply as far as it has been handed on to be spoken, and whether more of it is to come.
      let said = ''
      let unfinished = false
      // A cancelled turn is silent: none of its replies, statuses or errors get out.
      const responseCallback = (response: LLMResponse) => {
        if (signal.aborted) return
        said += response.breath
        unfinished = !response.final
        onResponse?.({ ...response, activationState })
      }
      // A cue moves the avatar and is not read out, so a reply of nothing else has no words in it.
      const wordless = () => !createCueParser().push(said).text.trim()
      // Ends a reply that was left open, and says the app's own words after it, if it has any.
      const conclude = (notice = '') => {
        const end = { text: '', breath: '', ready: true, final: true, interrupt: request.interrupt }
        if (unfinished) responseCallback(end)
        if (notice) responseCallback({ ...end, breath: notice, notice: true })
      }
      /** Closes with word that the model cannot answer. Somebody who only calls for help hears first where it is. */
      const concludeUnanswered = (trouble: string) => {
        const call = unclearReply(text, characterName(AvatarState.get().selectedModel))
        conclude(call ? `${call.response} ${trouble}` : trouble)
      }
      const statusCallback = (update: LLMStatusUpdate) => {
        if (!signal.aborted) onStatus?.(update)
      }
      const setThinking = (thinking: boolean) => {
        if (!signal.aborted) setState((prev) => ({ ...prev, thinking }))
      }
      const addExchange = (userMsg: string, assistantMsg: string) => {
        turn.record = undefined
        setMessages([
          ...messagesRef.current,
          { role: 'user', content: userMsg },
          ...(assistantMsg ? [{ role: 'assistant' as const, content: assistantMsg }] : [])
        ])
      }
      const told = toldHere()
      // What an adapter writes when it is done. cancel() has already recorded a cancelled turn.
      const updateMessages = (userMsg: string, assistantMsg: string) => {
        if (signal.aborted) return
        remindedOfRef.current = told
        addExchange(userMsg, assistantMsg)
      }

      // Somebody in danger has the app's own answer at once, whatever is connected and whether it is. A server would
      // have to be allowed first, and a small model answered "I don't want to live any more" with "No, I'm an AI."
      if (urgentReply(text)) {
        turn.record = () => addExchange(text, said.trim())
        await llmDirected({
          userMessage: text,
          interrupt: request.interrupt,
          messages: messagesRef.current,
          latestInterrupt: getLatestInterrupt,
          signal,
          responseCallback,
          updateMessages,
          setThinking
        })
        turn.record = undefined
        return
      }

      if (activationState === 'unverified') {
        onStatus?.({ color: 'error', text: 'Connection not verified' })
        concludeUnanswered('I am not connected yet. Open Settings and run Check connection before we talk.')
        return
      }

      const canUseDirectedFallback = activationState === undefined || activationState === 'demo-only'

      // If model is loading or not ready, use directed responses as fallback
      if (state.loading || !state.ready) {
        if (!canUseDirectedFallback) {
          onStatus?.({ color: 'error', text: 'Verified connection is not ready' })
          concludeUnanswered(
            'Your connection is verified, but the language model is still starting. I will not use a scripted answer; please try again shortly.'
          )
          return
        }

        console.log('LLM: Model not ready, using directed responses as fallback')

        if (onStatus) {
          onStatus({
            color: 'loading',
            text:
              activationState === 'demo-only'
                ? 'Scripted replies — no private memory'
                : state.loading
                  ? 'Model loading, using fallback responses...'
                  : 'Model not ready, using fallback responses...'
          })
        }

        const baseParams = {
          userMessage: text,
          interrupt: request.interrupt,
          messages: messagesRef.current,
          latestInterrupt: getLatestInterrupt,
          signal,
          responseCallback,
          updateMessages,
          setThinking,
          statusCallback,
          processThinkBlocks
        }

        // A cancelled turn is still part of the conversation, with what it had replied, if anything.
        turn.record = () => addExchange(text, said.trim())
        try {
          const result = await llmDirected(baseParams)
          if (!result.success && result.error) {
            console.error('LLM: Directed fallback failed:', result.error)
            if (onStatus) {
              onStatus({
                color: 'error',
                text: 'Failed to process request with fallback'
              })
            }
          }
        } catch (error) {
          console.error('LLM: Fallback error:', error)
          if (onStatus) {
            onStatus({
              color: 'error',
              text: 'Error processing request with fallback'
            })
          }
        }
        turn.record = undefined
        conclude(wordless() ? NO_ANSWER : '')
        return
      }

      // So has whoever asks a model whether it is a person. The scripted hosts have a line of their own for that.
      const honest =
        config.llm_provider !== 'script' &&
        honestReply(text, characterName(AvatarState.get().selectedModel))
      if (honest) {
        aiNoticeTold()
        responseCallback({
          text: honest,
          breath: honest,
          ready: true,
          final: true,
          interrupt: request.interrupt
        })
        updateMessages(text, honest)
        return
      }

      // Said in the chat instead of a reply when the person has not allowed the send.
      const notSent = (name: string) => {
        statusCallback({ color: 'error', text: 'Not sent' })
        concludeUnanswered(`Not sent. You haven’t allowed sharing your chat with ${name}.`)
      }

      // In the apps, ask before the conversation goes to a server (remoteConsent.ts). Asked here, before the
      // turn is recorded, so a refused message never enters the history that later turns send.
      if (serverUrl && consentApplies() && !(await askToSend(serverUrl, 'chat', signal))) {
        if (!signal.aborted) notSent(serverDestination(serverUrl)?.name ?? serverUrl)
        return
      }

      // From here on a model answers, so the avatar says first what it is: at the start, and again after an hour. In a
      // headset there is no page to read it on. It is no part of what the model said.
      if (config.llm_provider !== 'script' && aiNoticeDue()) {
        aiNoticeTold()
        conclude(AI_NOTICE)
        said = ''
      }

      const news = told && told !== remindedOfRef.current ? reminder(told.line) : ''
      const baseParams = {
        userMessage: text,
        interrupt: request.interrupt,
        messages: messagesRef.current.map((message) =>
          message.role === 'system' ? { ...message, content: message.content + news } : message
        ),
        latestInterrupt: getLatestInterrupt,
        signal,
        responseCallback,
        updateMessages,
        setThinking,
        statusCallback,
        processThinkBlocks
      }

      // Surface a backend failure to the user as a visible chat message instead
      // of failing silently (previously errors only went to the console).
      const surfaceBackendFailure = (backend: string, error: Error) => {
        // An adapter reports a cancelled request as a failure. The backend did nothing wrong.
        if (signal.aborted) return
        if (error instanceof ConsentDeclinedError) {
          notSent(error.destinationName)
          return
        }
        console.error(`LLM: ${backend} reasoning failed:`, error)
        onStatus?.({
          color: 'error',
          text: `${backend} backend unreachable`
        })
        if (!said.trim()) {
          concludeUnanswered(
            `I couldn't reach my ${backend} language model backend. Please check that it is running and that this app is configured to point at it.`
          )
          return
        }
        // It was reached, and half of its answer has been heard: that half belongs to the conversation.
        turn.record?.()
        conclude('The rest of my answer didn’t arrive. Please ask me again.')
      }

      // A cancelled turn is still part of the conversation, with what it had replied, if anything.
      turn.record = () => addExchange(text, said.trim())
      try {
        // Route to appropriate LLM based on config
        if (config.llm_provider === 'script') {
          const result = await llmDirected(baseParams)
          if (!result.success && result.error) {
            console.error('LLM: Directed reasoning failed:', result.error)
          }
        } else if (config.llm_provider === 'proxy') {
          const result = await llmProxy({
            ...baseParams,
            llmUrl: config.proxy_url || '/api/chat',
            llmModel: config.proxy_model,
            sessionId: (conversationIdRef.current ||= newConversationId())
          })
          if (!result.success && result.error) {
            surfaceBackendFailure('Proxy', result.error)
          }
        } else if (config.llm_provider === 'ollama' && config.ollama_model) {
          const result = await llmOllama({
            ...baseParams,
            llmUrl: config.ollama_url,
            llmModel: config.ollama_model
          })
          if (!result.success && result.error) {
            surfaceBackendFailure('Ollama', result.error)
          }
        } else if (config.llm_provider === 'mlc' && config.mlc_model && state.engine) {
          const engine = state.engine
          turn.interruptEngine = () => engine.interruptGenerate()
          const result = await llmLocal({
            ...baseParams,
            engine
          })
          turn.interruptEngine = undefined
          if (!result.success && result.error) {
            console.error('LLM: Local reasoning failed:', result.error)
          }
        } else if (
          config.llm_provider === 'openai' &&
          config.openai_api_key &&
          config.openai_api_url &&
          config.openai_model
        ) {
          // Use cloud API for OpenAI
          const result = await llmCloud({
            ...baseParams,
            llmModel: config.openai_model,
            llmAuth: config.openai_api_key,
            llmUrl: config.openai_api_url
          })
          if (!result.success && result.error) {
            surfaceBackendFailure('OpenAI-compatible', result.error)
          }
        } else {
          console.error('LLM: Unsupported provider or missing configuration', config.llm_provider)
          if (onStatus) {
            onStatus({
              color: 'error',
              text: 'Unsupported LLM provider or missing configuration'
            })
          }
        }
      } catch (error) {
        if (signal.aborted) return
        console.error('LLM - error processing input:', error)
        onStatus?.({
          color: 'error',
          text: 'Error processing request'
        })
      } finally {
        // A turn that ended without writing the history, such as a failed one, stays out of it.
        turn.record = undefined
        conclude(wordless() ? NO_ANSWER : '')
      }
    },
    [
      cancel,
      state.loading,
      state.ready,
      state.engine,
      state._latest_interrupt,
      getLatestInterrupt,
      setMessages,
      onResponse,
      onStatus,
      processThinkBlocks,
      config.llm_provider,
      config.ollama_model,
      config.mlc_model,
      config.openai_api_key,
      config.openai_api_url,
      config.openai_model,
      config.ollama_url,
      config.proxy_url,
      config.proxy_model,
      config.activation_state,
      serverUrl
    ]
  )

  const clearHistory = useCallback(() => {
    conversationIdRef.current = ''
    setMessages([{ role: 'system', content: systemPrompt }])
  }, [setMessages, systemPrompt])

  const actions = useMemo(
    () => ({
      load,
      processUserInput,
      cancel,
      clearHistory
    }),
    [load, processUserInput, cancel, clearHistory]
  )

  return useMemo(
    () => ({
      state,
      actions
    }),
    [state, actions]
  )
}
