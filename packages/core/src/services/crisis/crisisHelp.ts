/**
 * Where to find help, shown by the app itself when the person's own words say that they may kill or hurt themselves.
 *
 * It does not depend on a model. Whatever takes in the person's words, typed or turned into text from their voice,
 * hands them to offerCrisisHelp() before anything answers. The CrisisHelp card opens on the page, and in VR and AR,
 * where no page is in sight, a sign in the scene (XRNotice).
 *
 * The words are looked at here, on the device, and forgotten. Whether the card is open is kept in memory only. None of
 * it is stored, logged or sent.
 */
import { createSimpleStore } from '@hexafield/simple-store'
import { useSyncExternalStore } from 'react'

import { mentionsSelfHarm } from './selfHarmWords'

export const CRISIS_TITLE = 'If you are thinking about suicide or hurting yourself, you can talk to someone now.'
export const CRISIS_TEXT =
  'In the US and Canada, call or text 988, any time, free. If someone is in danger right now, call 911. ' +
  'Anywhere else, find a helpline at findahelpline.com.'

const CrisisHelpStore = createSimpleStore<boolean>(false)

/** Opens the card if these words, the person's own, say that they may kill or hurt themselves. */
export function offerCrisisHelp(words: string): void {
  if (mentionsSelfHarm(words)) CrisisHelpStore.set(true)
}

export function closeCrisisHelp(): void {
  CrisisHelpStore.set(false)
}

const subscribe = (listener: () => void) => CrisisHelpStore.subscribe(listener)

/** Whether the card is open. */
export const crisisHelpOpen = (): boolean => CrisisHelpStore.get()

/** Whether the card is open, for a component. */
export function useCrisisHelp(): boolean {
  return useSyncExternalStore(subscribe, crisisHelpOpen, crisisHelpOpen)
}
