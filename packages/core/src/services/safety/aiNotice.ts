import { createSimpleStore } from '@hexafield/simple-store'

/** What the avatar says of itself before the first answer of a model, and to whoever asks whether it is a person. */
export const AI_NOTICE = 'I’m an AI, not a person.'

/**
 * Washington State asks for a reminder every three hours, and every hour for somebody under 18. The app does not know
 * how old anybody is, so everybody is told every hour.
 */
const AGAIN_MS = 3_600_000

let told = -Infinity

export const aiNoticeDue = (now = Date.now()) => now - told >= AGAIN_MS

export const aiNoticeTold = (now = Date.now()) => {
  told = now
}

/** Whether the card about the character, and what it does for somebody in danger, is open (SafetySheet). */
export const SafetyState = createSimpleStore({ open: false })
export const openSafety = () => SafetyState.set({ open: true })
