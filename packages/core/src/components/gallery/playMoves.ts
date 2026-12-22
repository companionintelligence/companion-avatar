import type { Move } from '@ci-avatar/engine/walk'
import { direct, director, onStageEvent, sight } from '../../services/stage'

/** How often to look, milliseconds. */
const beat = 100
/** How long a gesture may take to begin. Its motion is fetched the first time it is asked for. */
const patience = 6000
/** Longer than any gesture. */
const longest = 20000
/** Between one gesture and the next. */
const rest = 500

/**
 * Plays gestures one after another. The end of a gesture is not announced, so this watches the avatar's hands. It
 * ends when it is told to, when the visitor stops the avatar, and when any other order takes over. `onChange` hears
 * which one is playing, and nothing at the end.
 */
export function playMoves(moves: readonly Move[], onChange: (playing?: Move) => void): () => void {
  let at = -1
  let begun = false
  let waited = 0
  let still = 0
  let over = false

  const end = () => {
    if (over) return
    over = true
    clearInterval(timer)
    unhear()
    onChange()
  }
  const next = () => {
    at++
    begun = false
    waited = still = 0
    if (at >= moves.length || !direct({ do: 'perform', move: moves[at] })) return end()
    onChange(moves[at])
  }
  const look = () => {
    const { current, steering } = director
    if (steering || (current && current.do !== 'perform')) return end()
    // A spin is the whole body turning, with nothing for the hands to do.
    const moving = sight.gesturing || (moves[at] === 'spin' && !!current)
    begun ||= moving
    waited += beat
    still = begun && !moving ? still + beat : 0
    if (still >= rest || waited >= (begun ? longest : patience)) next()
  }

  const unhear = onStageEvent((event) => {
    if (event.type === 'still') end()
  })
  const timer = setInterval(look, beat)
  next()
  return end
}
