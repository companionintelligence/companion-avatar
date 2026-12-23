import type { ConversationMachine, ConversationState } from '@ci-avatar/engine'

/** What can be seen of a conversation at one moment. */
export interface Sensed {
  /** The avatar is heard. */
  speaking: boolean
  /** Something has been asked, and no word of the answer is there. */
  asked: boolean
  /** An answer, or the rest of one, is being written or turned into speech. */
  coming: boolean
  /** The microphone is open. */
  listening: boolean
}

/**
 * Tells the machine what has happened since the last look. It goes by the state the machine is in, so that nothing
 * is lost that came about when the machine could not use it, such as a microphone opened while the avatar spoke.
 */
export function tellMachine(machine: ConversationMachine, { speaking, asked, coming, listening }: Sensed): void {
  const is = (state: ConversationState) => machine.current === state
  if (speaking) {
    if (is('speaking')) return
    // A short answer can be written between two looks.
    if (!is('thinking')) machine.send('USER_SUBMITTED')
    machine.send('AUDIO_STARTED')
    return
  }
  // An answer that is only text, or has no voice to say it, ends without having been heard.
  if (is('speaking') || (is('thinking') && !coming && !asked)) machine.send('AUDIO_ENDED')
  if (asked) {
    if (!is('thinking')) machine.send('USER_SUBMITTED')
  } else if (listening) {
    // Between two pieces of an answer it is still the avatar's turn.
    if (is('idle') && !coming) machine.send('MIC_OPENED')
  } else if (is('listening')) machine.send('MIC_CLOSED')
}
