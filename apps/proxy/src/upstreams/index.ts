import type { GenerationKind, ResolvedConfig } from '../config.js'
import { createAiAvatarKitAdapter } from './aiavatarkit.js'
import { createCiServerAdapter } from './ciServer.js'
import { createOllamaAdapter } from './ollama.js'
import { createOpenAIAdapter } from './openaiCompat.js'
import type { UpstreamAdapter } from './types.js'

/** The kind of upstream that generates replies: APP_UPSTREAM, or APP_MEMORY_GENERATION_UPSTREAM for `ci-server`. */
export function generationKind(cfg: ResolvedConfig): GenerationKind {
  return cfg.upstream === 'ci-server' ? cfg.memoryGenerationUpstream : cfg.upstream
}

/** The generating upstream alone, with no memory around it. */
export function selectGeneration(cfg: ResolvedConfig): UpstreamAdapter {
  switch (generationKind(cfg)) {
    case 'openai':
      return createOpenAIAdapter(cfg)
    case 'aiavatarkit':
      return createAiAvatarKitAdapter(cfg)
    case 'ollama':
    default:
      return createOllamaAdapter(cfg)
  }
}

/** What chat goes through: the generating upstream, with Companion Memory around it when APP_CISERVER_URL is set. */
export function selectUpstream(cfg: ResolvedConfig): UpstreamAdapter {
  const generation = selectGeneration(cfg)
  return cfg.ciServerUrl ? createCiServerAdapter(cfg, generation) : generation
}

export type { UpstreamAdapter } from './types.js'
export type { ChatEvent, ChatMessage, ChatRequest } from './types.js'
