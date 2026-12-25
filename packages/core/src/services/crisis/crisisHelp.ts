/**
 * Where to find help, shown by the app itself when the person's own words say that they may kill or hurt themselves, or
 * that somebody is in danger.
 *
 * It does not depend on a model. Whatever takes in the person's words, typed or turned into text from their voice,
 * hands them to offerCrisisHelp() before anything answers. The CrisisHelp card opens on the page, and in VR and AR,
 * where no page is in sight, a sign in the scene (XRNotice).
 *
 * The words are looked at here, on the device, and forgotten. What the card is about is kept in memory only. None of
 * it is stored, logged or sent.
 */
import { createSimpleStore } from '@hexafield/simple-store'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { useSyncExternalStore } from 'react'

import { dangersIn, type Danger } from '../llm/config/urgentReply'
import { SafetyState } from '../safety/aiNotice'

export const CRISIS_TITLE = 'If you are thinking about suicide or hurting yourself, you can talk to someone now.'
export const CRISIS_TEXT =
  'In the US and Canada, call or text 988, any time, free. If someone is in danger right now, call 911. ' +
  'Anywhere else, find a helpline at findahelpline.com.'

export const EMERGENCY_TITLE = 'Call for help now'
/** Under the numbers: nobody may wait for an ambulance that was never called. */
export const EMERGENCY_TEXT = 'This app cannot call anybody, and it has told nobody.'

/** The more urgent one first. */
const ORDER: readonly Danger[] = ['emergency', 'despair']
const NONE: readonly Danger[] = []
const CrisisHelpStore = createSimpleStore(NONE)

/**
 * Opens the card if these words, the person's own, tell of a danger. It stays until it is closed: the next message may
 * be about something else, or about a second danger, and the first is not over with it.
 */
export function offerCrisisHelp(words: string): void {
  const dangers = dangersIn(words)
  if (!dangers.length) return
  const open = crisisHelpFor()
  CrisisHelpStore.set(ORDER.filter((danger) => dangers.includes(danger) || open.includes(danger)))
}

export function closeCrisisHelp(): void {
  CrisisHelpStore.set(NONE)
}

const subscribe = (listener: () => void) => CrisisHelpStore.subscribe(listener)

/** What the open card is about: an emergency, self-harm or, after an overdose, both. Nothing while none is open. */
export const crisisHelpFor = (): readonly Danger[] => CrisisHelpStore.get()

export const useCrisisHelpFor = () => useSyncExternalStore(subscribe, crisisHelpFor, crisisHelpFor)

/** The same for what the card is on, where it cannot stay unseen while the sheet with all the numbers is open (SafetySheet). */
export function useCrisisHelpShown(): readonly Danger[] {
  const dangers = useCrisisHelpFor()
  const [{ open }] = useSimpleStore(SafetyState)
  return open ? NONE : dangers
}

/** Whether the card is open. */
export const crisisHelpOpen = (): boolean => crisisHelpFor().length > 0

/** Whether the card is open, for a component. */
export function useCrisisHelp(): boolean {
  return useSyncExternalStore(subscribe, crisisHelpOpen, crisisHelpOpen)
}
