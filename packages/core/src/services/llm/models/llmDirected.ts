import { AvatarState } from '../../../components/scene/avatar/avatarState'
import { openScene } from '../../../components/scene/environment/scenes/openScene'
import { characterName } from '../../characters'
import { EMOTIONS, type EmotionType } from '../../emote/emoteTypes'
import { guideReply, mentions } from '../config/guide'
import { DIRECTED_RESPONSES_URL } from '../config/llmConfig'
import { readLatestInterrupt } from '../llmInterrupt'
import type { LLMParams, LLMResult } from '../llmTypes'

export interface DirectedResponse {
  id?: string
  response: string
  /** The face to say it with, one of the app's own emotions. Left out, it is read from the words. */
  emotion?: EmotionType
}

export interface TriggerGroup {
  // Backward compatibility: support legacy single trigger as well as new multiple triggers
  trigger?: string
  triggers?: string[]
  responses: DirectedResponse[]
}

export interface DirectedConfig {
  triggers: TriggerGroup[]
}

let directedConfig: DirectedConfig | null = null

async function loadDirectedResponses(): Promise<DirectedConfig> {
  if (directedConfig) {
    return directedConfig
  }

  try {
    const response = await fetch(DIRECTED_RESPONSES_URL)
    if (!response.ok) {
      throw new Error(`Failed to load responses: ${response.statusText}`)
    }

    const config: DirectedConfig = await response.json()
    // Whoever writes the file may use a word the face has no expression for. The line's own words decide then.
    for (const { responses } of config.triggers)
      for (const reply of responses)
        if (reply.emotion && !EMOTIONS.includes(reply.emotion)) delete reply.emotion
    directedConfig = config
    return config
  } catch (error) {
    console.error('Directed LLM: Failed to load responses:', error)
    throw error
  }
}

function getTriggerList(group: TriggerGroup): string[] {
  if (Array.isArray(group.triggers) && group.triggers.length > 0) return group.triggers
  if (group.trigger) return [group.trigger]
  return []
}

function findResponse(userMessage: string, config: DirectedConfig): DirectedResponse | null {
  const lowerMessage = userMessage.toLowerCase().trim()

  // Find exact trigger match first (any trigger in the set)
  const exactMatch = config.triggers.find((group) => {
    const triggers = getTriggerList(group).map((t) => t.toLowerCase())
    return triggers.includes(lowerMessage)
  })
  if (exactMatch) {
    const randomIndex = Math.floor(Math.random() * exactMatch.responses.length)
    return exactMatch.responses[randomIndex]
  }

  // Find partial trigger match (message contains any trigger as whole words)
  const partialMatch = config.triggers.find((group) => {
    const triggers = getTriggerList(group).map((t) => t.toLowerCase())
    return triggers.some((t) => mentions(lowerMessage, t))
  })
  if (partialMatch) {
    const randomIndex = Math.floor(Math.random() * partialMatch.responses.length)
    return partialMatch.responses[randomIndex]
  }

  return null
}

function getDefaultResponse(config: DirectedConfig): DirectedResponse | null {
  // Look for a group that includes a 'default' trigger (case-insensitive)
  const defaultGroup = config.triggers.find((group) => {
    const triggers = getTriggerList(group).map((t) => t.toLowerCase())
    return triggers.includes('default')
  })
  if (defaultGroup) {
    const randomIndex = Math.floor(Math.random() * defaultGroup.responses.length)
    return defaultGroup.responses[randomIndex]
  }
  return null
}

export async function llmDirected(params: LLMParams): Promise<LLMResult> {
  const { userMessage, interrupt, latestInterrupt, responseCallback, updateMessages, setThinking } = params

  // Re-read on every guard so a newer user turn cancels this stream mid-flight.
  const latest = () => readLatestInterrupt(latestInterrupt)

  if (interrupt < latest()) {
    console.log('LLM: Directed request outdated, stopping')
    return { success: false, error: new Error('Request outdated') }
  }

  setThinking?.(true)

  try {
    // A scene with a host has a script of its own. The rest share one file.
    const scene = openScene()
    let directedResponse: DirectedResponse | null | undefined =
      scene && guideReply(scene, userMessage, characterName(AvatarState.get().selectedModel))
    if (!directedResponse) {
      const config = await loadDirectedResponses()
      directedResponse = findResponse(userMessage, config) || getDefaultResponse(config)
    }

    if (!directedResponse) {
      setThinking?.(false)
      return { success: false, error: new Error('No response found') }
    }

    // Simulate streaming response like LLM
    const sentences = directedResponse.response.match(/[^.!?]+[.!?]+/g) || []
    let fullResponse = ''
    let bcounter = 0

    for (let i = 0; i < sentences.length; i++) {
      if (interrupt < latest()) {
        console.log('LLM: Directed request interrupted')
        break
      }

      const sentence = sentences[i].trim()
      fullResponse += (i > 0 ? ' ' : '') + sentence

      if (responseCallback) {
        responseCallback({
          text: fullResponse,
          // The transcript concatenates breaths verbatim. Keep its word boundary.
          breath: (i > 0 ? ' ' : '') + sentence,
          ready: true,
          final: i === sentences.length - 1,
          interrupt,
          rcounter: 1000,
          bcounter,
          emotion: directedResponse.emotion
        })
      }

      bcounter++

      // Small delay to simulate streaming
      await new Promise((resolve) => setTimeout(resolve, 200))
    }

    updateMessages?.(userMessage, fullResponse)
    setThinking?.(false)

    return { success: true, fullResponse }
  } catch (error) {
    console.error('LLM: Directed reasoning error', error)
    setThinking?.(false)
    return { success: false, error: error as Error }
  }
}
