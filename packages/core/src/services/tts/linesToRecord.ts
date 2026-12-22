import { SCENES } from '../../components/scene/environment/scenes'
import { characterFor, type Character } from '../characters'
import { guideSentences } from '../llm/config/guide'
import { urgentReply } from '../llm/config/urgentReply'
import { helpLine, movementSentences, sentencesOf } from '../stage/stageReplies'
import { voiceSample } from './hearVoice'

export interface Part {
  character: Character
  lines: string[]
}

/**
 * What a host can say whatever their scene. In the visitor's own room they have none of the scene's things to offer,
 * and at most a seat. One message each brings out the answers to somebody in danger.
 */
function saidByAll(): string[] {
  const seats = SCENES.flatMap(({ stage }) => stage.seats)
  const lines = [
    helpLine({ things: [], seats: [] }),
    helpLine({ things: [], seats }),
    ...['self-harm', 'this is an emergency'].map((message) => urgentReply(message)!.response),
    voiceSample
  ]
  return [...movementSentences(), ...lines.flatMap(sentencesOf)]
}

/**
 * What each host is recorded saying: every sentence of the script of their own scene, and all that any host says.
 * `scripts/voices/record.mjs` records what is here, and a test looks for what is missing.
 */
export function linesToRecord(): Part[] {
  const parts = new Map<string, Part>()
  for (const scene of SCENES) {
    const character = scene.guide && characterFor(scene.host)
    if (!character) continue
    const said = parts.get(character.id)?.lines ?? saidByAll()
    parts.set(character.id, { character, lines: [...new Set([...said, ...guideSentences(scene)])] })
  }
  return [...parts.values()]
}
