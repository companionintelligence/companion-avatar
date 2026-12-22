import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm'

import type { EmotionType } from '../emote/emoteTypes'
import type { LatestInterrupt } from './llmInterrupt'
import type { ActivationState } from './config/llmConfig'

export interface LLMMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
}



export interface WebLLMStreamChunk {
  choices: Array<{
    delta: {
      content?: string
    }
    finish_reason?: string
  }>
}

export interface WebLLMNonStreamResponse {
  choices: Array<{
    message: {
      content: string
    }
    finish_reason?: string
  }>
}

export type WebLLMResponse = AsyncIterable<WebLLMStreamChunk> & WebLLMNonStreamResponse

export interface WebLLMEngine {
  chat: {
    completions: {
      create: (params: {
        messages: Array<{ role: string; content: string }>
        stream?: boolean
      }) => Promise<WebLLMResponse>
    }
  }
  getMessage: () => Promise<string>
  interruptGenerate?: () => void
}

export interface LLMState {
  messages: LLMMessage[]
  thinking: boolean
  ready: boolean
  loading: boolean
  selectedModel: string
  engine: WebWorkerMLCEngine | null
  _latest_interrupt: number
}

export interface LLMResponse {
  text: string
  breath: string
  ready: boolean
  final: boolean
  interrupt: number
  activationState?: ActivationState
  rcounter?: number
  bcounter?: number
  /** The app's own words (not sent, not reachable), not a reply from the model. */
  notice?: boolean
  /** The feeling a scripted reply was written with. Without one it is read from the words. */
  emotion?: EmotionType
}

export interface LLMStatusUpdate {
  color: 'ready' | 'loading' | 'error'
  text: string
}

export interface LLMPerformRequest {
  text: string
  human: boolean
  final: boolean
  bargein: boolean
  interrupt: number
}

export interface LLMParams {
  userMessage: string
  interrupt: number
  messages: LLMMessage[]
  // Either a fixed timestamp or a live getter for the newest turn's interrupt.
  // The getter form lets an in-flight stream from an older turn self-cancel.
  latestInterrupt: LatestInterrupt
  // Aborted when the turn is cancelled. An adapter then ends its request and returns.
  signal?: AbortSignal
  responseCallback?: (response: LLMResponse) => void
  updateMessages?: (userMessage: string, assistantMessage: string) => void
  setThinking?: (thinking: boolean) => void
  statusCallback?: (update: LLMStatusUpdate) => void
  processThinkBlocks?: (input: string) => { cleanedResponse: string; thinkBlocks: string[] }
  engine?: WebWorkerMLCEngine
  llmUrl?: string
  llmModel?: string
  llmAuth?: string
  isFlowise?: boolean
  /** One id per conversation, sent to the proxy so Companion Memory can keep the conversation's turns together. */
  sessionId?: string
}

export interface LLMResult {
  success: boolean
  fullResponse?: string
  thinkBlocks?: string[]
  error?: Error
}


