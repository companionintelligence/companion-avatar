import type { ConversationEvent } from '@ci-avatar/engine'

/** What an app can see of the conversation at one moment. */
export interface TurnReading {
  /** The microphone is open. */
  listening: boolean
  /** The model is working on a reply. */
  thinking: boolean
  /** A sentence of the reply is being heard. */
  speaking: boolean
  /** Sentences are waiting for their audio, or being heard. */
  queued: boolean
  /** Names the message being answered, which tells a new one from the rest of the old reply. */
  turn: number
}

export const AT_REST: TurnReading = { listening: false, thinking: false, speaking: false, queued: false, turn: 0 }

const underWay = ({ thinking, speaking, queued }: TurnReading) => thinking || speaking || queued
/** The microphone is open and it is the visitor's turn. */
const awaitsWords = (reading: TurnReading) => reading.listening && !underWay(reading)

/**
 * The events that take the ConversationMachine from one reading to the next.
 *
 * AUDIO_ENDED ends a turn, so it is sent once nothing is thinking, queued or heard any more. That is the
 * promise in spec/conversation/conversation.md: a reply without sound ends too, and the gap a slow server
 * leaves between two sentences does not end one.
 *
 * The machine takes MIC_OPENED only between turns, so a microphone left on through a reply is reported again after it.
 */
export function turnEvents(was: TurnReading, now: TurnReading): ConversationEvent[] {
  const wasBusy = underWay(was)
  const busy = underWay(now)
  const newMessage = now.thinking && (!was.thinking || now.turn !== was.turn)
  const begins = busy && (!wasBusy || newMessage)

  const events: ConversationEvent[] = []
  // A new message cuts the old reply off, and the machine takes it only once that reply is released.
  if (begins && wasBusy) events.push('BARGE_IN')
  if (begins) events.push('USER_SUBMITTED')
  if (now.speaking && (!was.speaking || begins)) events.push('AUDIO_STARTED')
  if (wasBusy && !busy) events.push('AUDIO_ENDED')
  if (awaitsWords(now) && !awaitsWords(was)) events.push('MIC_OPENED')
  if (awaitsWords(was) && !now.listening && !busy) events.push('MIC_CLOSED')
  return events
}
