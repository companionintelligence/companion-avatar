// Only finalized visitor input can request movement. Neither model text nor
// partial speech hypotheses reach this parser. The grammar is the app's own, so
// a phrase means the same thing typed, spoken here, or said in a headset.
import { dangersIn } from '../../packages/core/src/services/llm/config/urgentReply.ts'
import { hear } from '../../packages/engine/src/walk/commands.ts'

// What the Walk page can do. Any other order stays in the conversation.
const motions = { stop: 'Stay', stay: 'Stay', follow: 'Follow', come: 'Come', closer: 'Closer', front: 'Front', back: 'Back', explore: 'Explore' }

function motionOf(action) {
  if (action.do === 'side') return action.side === 'left' ? 'Left' : 'Right'
  return motions[action.do]
}

export function splitMotion(text, name) {
  if (typeof text !== 'string' || !text.trim() || text.length > 500) throw Error('Invalid transcript')
  const { actions, question } = hear(text, { name })
  // The page carries out one order at a time, but a stop counts whatever else is said with it.
  const asked = actions.map(motionOf)
  const motion = asked.length === 1 ? asked[0] : asked.find((one) => one === 'Stay')
  return motion ? { motion, question } : { question: text.trim() }
}

export function visitorTurn(story, transcript, walk) {
  if (walk === undefined) return { question: transcript }
  if (walk !== 'mixed' && walk !== 'only') throw Error('Invalid voice mode')
  const { motion, question } = splitMotion(transcript, story.name)
  if (walk === 'only') return { motion, question: '' }
  // "My dad collapsed. Stop!" stops the avatar, and is answered all the same, as in the app (useAgent.ts).
  return { motion, question: dangersIn(transcript).length ? transcript.trim() : question }
}
