import type { Move } from '@ci-avatar/engine/walk'
import { direct } from '../../../services/stage'

/** What a tap on the avatar gets, one after another. */
const greetings: readonly Move[] = ['wave', 'nod', 'cheer', 'shrug']
let taps = 0

/** Answer a tap, wherever on the avatar it was. False when nobody is there to answer. */
export function greet(): boolean {
  const answered = direct({ do: 'perform', move: greetings[taps % greetings.length] })
  if (answered) taps++
  return answered
}
