import shared from '../../../../../apps/web/public/assets/directed-responses.json'
import { SCENES } from '../../components/scene/environment/scenes'
import { characterFor, type Character } from '../characters'
import { guideSentences } from '../llm/config/guide'
import { HEARD, saidByEveryHost, type DirectedConfig } from '../llm/config/scriptedReply'
import { unclearReply, urgentReply } from '../llm/config/urgentReply'
import { helpLine, movementSentences, sentencesOf } from '../stage/stageReplies'
import { duetSources, rehearsals } from './duet'
import { voiceSample } from './hearVoice'

export interface Part {
  character: Character
  lines: string[]
}

/**
 * What a host can say whatever their scene. In the visitor's own room they have none of the scene's things to offer,
 * and at most a seat. One message each brings out the answers to somebody in danger. What every visitor may need to
 * know is in the shared answers.
 */
function saidByAll(): string[] {
  const seats = SCENES.flatMap(({ stage }) => stage.seats)
  const lines = [
    helpLine({ things: [], seats: [] }),
    helpLine({ things: [], seats }),
    ...['self-harm', 'this is an emergency'].map((message) => urgentReply(message)!.response),
    unclearReply('Help me!')!.response,
    ...(shared as DirectedConfig).triggers
      .filter(saidByEveryHost)
      .flatMap(({ responses }) => responses.map(({ response }) => response)),
    HEARD,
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
  for (const source of duetSources) {
    const character = characterFor(source)!
    parts.set(character.id, { character, lines: rehearsals.flatMap(({ lines }) => [...lines]) })
  }
  return [...parts.values()]
}
