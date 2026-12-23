import { AvatarState } from '../../../components/scene/avatar/avatarState'
import { openScene } from '../../../components/scene/environment/scenes/openScene'
import { characterName } from '../../characters'
import { EMOTIONS } from '../../emote/emoteTypes'
import { inRealRoom } from '../../stage/realRoom'
import { sentencesOf } from '../../stage/stageReplies'
import { guideReply } from '../config/guide'
import { DIRECTED_RESPONSES_URL } from '../config/llmConfig'
import { scriptedReply, type DirectedConfig } from '../config/scriptedReply'
import { urgentReply } from '../config/urgentReply'
import { readLatestInterrupt } from '../llmInterrupt'
import type { LLMParams, LLMResult } from '../llmTypes'

let directedConfig: DirectedConfig | null = null

async function loadDirectedResponses(): Promise<DirectedConfig> {
  if (directedConfig) {
    return directedConfig
  }

  try {
    // Browsers keep everything in this folder for a year. This file changes under the same name.
    const response = await fetch(DIRECTED_RESPONSES_URL, { cache: 'no-cache' })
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
    // A scene with a host has a script of its own. The rest share one file, and so does the visitor's own room:
    // none of the scene's things are there.
    const scene = inRealRoom() ? undefined : openScene()
    const name = characterName(AvatarState.get().selectedModel)
    let directedResponse = urgentReply(userMessage) ?? (scene && guideReply(scene, userMessage, name))
    // Several words, such as "Casual Person", describe an avatar and are no name to give.
    if (!directedResponse)
      directedResponse = scriptedReply(
        userMessage,
        await loadDirectedResponses(),
        name?.includes(' ') ? undefined : name
      )

    if (!directedResponse) {
      setThinking?.(false)
      return { success: false, error: new Error('No response found') }
    }

    // Simulate streaming response like LLM
    const sentences = sentencesOf(directedResponse.response)
    let fullResponse = ''
    let bcounter = 0

    for (let i = 0; i < sentences.length; i++) {
      if (interrupt < latest()) {
        console.log('LLM: Directed request interrupted')
        break
      }

      const sentence = sentences[i]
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
