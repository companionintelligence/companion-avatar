/** What a voice is tried with in the settings. The hosts are recorded saying it, as they are for their own scenes. */
export const voiceSample = 'Hello, this is how I will sound from now on.'

/** Says a sentence at once, whatever is being said. False when there was nothing to hear. */
export type SayNow = (sentence: string) => Promise<boolean>

let sayNow: SayNow | undefined

/**
 * The running voice service offers itself here, so that the settings try a voice on the avatar who will speak with it,
 * and their lips move too. Returns the way to take the offer back.
 */
export function offerVoice(service: SayNow): () => void {
  sayNow = service
  return () => {
    if (sayNow === service) sayNow = undefined
  }
}

/** Let the voice be heard with the settings as they are. False when it could not be. */
export const hearVoice = async (): Promise<boolean> => (await sayNow?.(voiceSample)) ?? false
