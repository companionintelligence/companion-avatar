import { emptyStage, hear, isStop } from '@ci-avatar/engine/walk'
import { AppConfigState } from '../../../app/appConfig'
import { AvatarState, nobodyHere } from '../../../components/scene/avatar/avatarState'
import { isOrbAvatarSource } from '../../../components/scene/avatar/orb/orbCatalog'
import type { SceneSpec } from '../../../components/scene/environment/scenes'
import { openScene } from '../../../components/scene/environment/scenes/openScene'
import { characterFor, characterName } from '../../characters'
import { EMOTIONS } from '../../emote/emoteTypes'
import { inRealRoom, RealRoomState } from '../../stage/realRoom'
import { helpLine, sentencesOf } from '../../stage/stageReplies'
import { director } from '../../stage/stageService'
import { guideReply, rememberLine } from '../config/guide'
import { DIRECTED_RESPONSES_URL } from '../config/llmConfig'
import {
  findGroup,
  HEARD,
  saidByEveryHost,
  scriptedReply,
  tellsOfMicrophone,
  type DirectedConfig
} from '../config/scriptedReply'
import { smallTalk } from '../config/smallTalk'
import { unclearReply, urgentReply } from '../config/urgentReply'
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

const first = (line: string) => sentencesOf(line)[0]

/**
 * The script the avatar answers from: the one of the open scene. In the visitor's own room only the host keeps to it,
 * and only to what holds anywhere, such as the first sentence of their small talk. The next one is about their place.
 * The answers that everybody shares are not recorded: with those a host would say "Hello" in the device's voice, and
 * "Coming." in their own.
 */
function openScript(): Pick<SceneSpec, 'stage' | 'guide' | 'host'> | undefined {
  const scene = openScene()
  if (scene?.guide && nobodyHere()) {
    // "What can you do?" is answered with orders, and nobody is there to carry them out. What to ask about is left.
    const help = { id: 'help', words: [], line: sentencesOf(scene.guide.otherwise).at(-1)! }
    return { ...scene, guide: { ...scene.guide, topics: [...scene.guide.topics, help] } }
  }
  if (!inRealRoom()) return scene
  if (!scene?.guide || characterFor(AvatarState.get().selectedModel) !== characterFor(scene.host))
    return undefined

  const { guide, host } = scene
  const stage = { ...emptyStage, ...RealRoomState.get().stage }
  const ask = first(helpLine(stage))
  const topics = guide.topics
    .filter(({ id }) => smallTalk.triggers.some(({ kind }) => kind === id))
    .map((topic) => ({ ...topic, line: first(topic.line) }))
  const honest = topics.find(({ id }) => id === 'real')?.line ?? first(guide.otherwise)
  // The sentence with the name, where it says no more than who they are: "I’m Theo, and I mend bicycles."
  const name = guide.hello.match(/I’m \{name\}(, (your|and I) [^.]+)?\./)?.[0]
  return {
    stage,
    host,
    guide: {
      ...guide,
      hello: `${name ?? honest} ${ask}`,
      topics,
      otherwise: `${first(guide.otherwise)} ${ask}`,
      asks: []
    }
  }
}

/**
 * What a question that every host answers alike has in it. Only such a question makes a host wait for the shared
 * answers. In a scene "Is it safe?" is about the bicycle's brakes.
 */
const alike = new RegExp(
  '\\b(?:privacy|private|data|record(?:ed|ing)?|listen(?:ing)?|spying|watching|filming|camera|pictures|secure|trust|' +
    'app|stored?|saved?|keep|share|send|chat|who|see|look|wearing|pretty|beautiful|room|house|know|say|how do i|' +
    'talk|speak|hear|mic|microphone|voice|sound|silent|louder|quiet|volume)\\b',
  'i'
)

/** "What do you keep in there?" is about a cupboard, and not about what the app keeps of somebody. */
const ofTheRoom = /\b(?:keep|store|save) (?:in|on|under|behind) (?:here|there|it|this|that)\b/i

/**
 * Whether somebody asks what is seen, heard or kept of them, how to be heard, or how to leave. In a scene the question
 * must be nothing else, or "Who can see Jupiter?" would be one. In the visitor's own room the camera is on, and more may
 * follow.
 */
async function isForAnyHost(message: string, name?: string): Promise<boolean> {
  const here = inRealRoom()
  if (!here && (!alike.test(message) || ofTheRoom.test(message))) return false
  // Without the shared answers a host still has a script.
  const shared = await loadDirectedResponses().catch(() => undefined)
  const group = shared && findGroup(message, shared, name?.toLowerCase(), here ? 1 : 0)
  // The switch for the microphone is in Controls, and they are not there in the visitor's own room.
  if (here && tellsOfMicrophone(group) && !AppConfigState.get().microphone) return false
  return saidByEveryHost(group)
}

/** Whether somebody asks for a movement. It comes here as a question only where nobody can make one. */
const ordered = (message: string, name?: string) =>
  hear(message, director.vocabulary(name)).actions.some((action) => !isStop(action))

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
    const name = characterName(AvatarState.get().selectedModel)
    const first = urgentReply(userMessage) ?? unclearReply(userMessage, name)
    // A scene with a host has a script of its own. The rest share one file.
    const script = first || (await isForAnyHost(userMessage, name)) ? undefined : openScript()
    let directedResponse = first ?? (script && guideReply(script, userMessage, name))
    // Several words, such as "Violet Orb", describe an avatar and are no name to give.
    if (!directedResponse) {
      const shared = scriptedReply(
        userMessage,
        await loadDirectedResponses(),
        name?.includes(' ') ? undefined : name
      )
      if (nobodyHere() && (shared?.id?.startsWith('can-do') || ordered(userMessage, name)))
        directedResponse = {
          response: 'You can’t see me here, so I can’t move or show you anything. We can still talk.'
        }
      else if (isOrbAvatarSource(AvatarState.get().selectedModel) && shared?.id?.startsWith('can-do'))
        directedResponse = {
          response:
            'Ask me to come closer, follow you or walk around you. I also know jokes, riddles and a few stories.'
        }
      // In a headset nobody can ask how to be heard before they are, and there are no Controls.
      else if (AppConfigState.get().microphone && shared?.id?.startsWith('microphone'))
        directedResponse = { response: HEARD }
      else directedResponse = shared
    }

    if (!directedResponse) {
      setThinking?.(false)
      return { success: false, error: new Error('No response found') }
    }
    if (!script) rememberLine(directedResponse.response)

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
