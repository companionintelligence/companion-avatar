/**
 * Where to find help, shown by the app itself when the person's own words say that they may kill or hurt themselves.
 *
 * It does not depend on a model. Whatever takes in the person's words, typed or turned into text from their voice,
 * hands them to offerCrisisHelp() before anything answers, and the CrisisHelp card opens.
 *
 * The words are looked at here, on the device, and forgotten. Whether the card is open is kept in memory only. None of
 * it is stored, logged or sent.
 */
import { createSimpleStore } from '@hexafield/simple-store'
import { useSyncExternalStore } from 'react'

import { mentionsSelfHarm } from './selfHarmWords'

const CrisisHelpStore = createSimpleStore<boolean>(false)

/** Opens the card if these words, the person's own, say that they may kill or hurt themselves. */
export function offerCrisisHelp(words: string): void {
  if (mentionsSelfHarm(words)) CrisisHelpStore.set(true)
}

export function closeCrisisHelp(): void {
  CrisisHelpStore.set(false)
}

const subscribe = (listener: () => void) => CrisisHelpStore.subscribe(listener)
const snapshot = () => CrisisHelpStore.get()

/** Whether the card is open. */
export function useCrisisHelp(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
