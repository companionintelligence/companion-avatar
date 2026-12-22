import { AvatarOptions } from '../../components/scene/avatar/AvatarOptions'

/**
 * The people the avatars play: a name to answer to, a job, and a voice. An avatar with no entry here still walks
 * and talks, under the name it has in the settings.
 *
 * Nothing here may import three.js: the settings and the voice service read it.
 */

/** How a character sounds, in the words each speech engine uses. */
export interface CharacterVoice {
  /** The Kokoro voice their lines are recorded with. HeadTTS and most speech servers can speak it live. */
  kokoro: string
  /** For a device's own voices, whose names differ from one system to the next. */
  gender: 'female' | 'male'
  accent: 'en-US' | 'en-GB'
}

export interface Character {
  /** Names their recordings' folder, so it must not change once lines are recorded. */
  id: string
  /** The avatar, as `AvatarState.selectedModel` holds it. */
  source: string
  name: string
  /** In a list, after the name: "Kitchen companion". */
  role: string
  /** Completes "You play Maya, …" for a connected model. */
  about: string
  voice: CharacterVoice
}

export const CAST: readonly Character[] = [
  {
    id: 'june',
    source: AvatarOptions['Rocketbox Female 07'],
    name: 'June',
    role: 'Night-shift operator',
    about: 'the woman operating Bay 07, a fictional 1976 computer room',
    voice: { kokoro: 'bf_emma', gender: 'female', accent: 'en-GB' }
  },
  {
    id: 'maya',
    source: AvatarOptions['Rocketbox Female 01'],
    name: 'Maya',
    role: 'Kitchen companion',
    about: 'a home cook who wastes nothing and never rushes anyone',
    voice: { kokoro: 'af_heart', gender: 'female', accent: 'en-US' }
  },
  {
    id: 'iris',
    source: AvatarOptions['Rocketbox Female 02'],
    name: 'Iris',
    role: 'Science guide',
    about: 'an astronomer who explains the night sky with everyday things',
    voice: { kokoro: 'bf_emma', gender: 'female', accent: 'en-GB' }
  },
  {
    id: 'theo',
    source: AvatarOptions['Rocketbox Male 05'],
    name: 'Theo',
    role: 'Cycle mechanic',
    about: 'a bicycle mechanic who would rather mend a thing than sell a new one',
    voice: { kokoro: 'am_michael', gender: 'male', accent: 'en-US' }
  },
  {
    id: 'felix',
    source: AvatarOptions['Rocketbox Male 04'],
    name: 'Felix',
    role: 'Record-shop owner',
    about: 'the owner of a small record shop, who has a story for every sleeve',
    voice: { kokoro: 'bm_george', gender: 'male', accent: 'en-GB' }
  }
]

const bySource = new Map(CAST.map((character) => [character.source, character]))
const names = new Map(Object.entries(AvatarOptions).map(([name, source]) => [source as string, name]))

/** Who an avatar plays, if they are one of the cast. */
export const characterFor = (source: string | null | undefined): Character | undefined =>
  source ? bySource.get(source) : undefined

/** What an avatar answers to: "June, follow me". A model loaded from an address has no name to call. */
export const characterName = (source: string | null | undefined): string | undefined =>
  source ? (bySource.get(source)?.name ?? names.get(source)) : undefined
