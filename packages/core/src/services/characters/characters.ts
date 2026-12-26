import { AvatarOptions } from '../../components/scene/avatar/AvatarOptions'
import { CC0_AVATAR_SOURCES } from '../../components/scene/avatar/cc0Avatars'
import { ORB_AVATAR_OPTIONS } from '../../components/scene/avatar/orb/orbCatalog'
import { libraryCharacters } from './rocketboxCast'

/**
 * The people the avatars play: a name to answer to, a job, and a voice. An avatar with no entry here still walks
 * and talks, under the name it has in the settings.
 *
 * Names are said out loud: each is one word with one common spelling, and no other such name begins with it. A job goes
 * with the clothes.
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

/** Clothes a character has, as an avatar of its own. */
export interface Outfit {
  source: string
  /** In a list: "Plum cardigan". */
  name: string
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
  /** For someone who can change: all they have, starting with what `source` wears. */
  outfits?: readonly Outfit[]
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
    voice: { kokoro: 'af_heart', gender: 'female', accent: 'en-US' },
    outfits: [
      { source: AvatarOptions['Rocketbox Female 01'], name: 'Teal shirt' },
      { source: AvatarOptions['Rocketbox Female 01 Rust'], name: 'Rust shirt' }
    ]
  },
  {
    id: 'iris',
    source: AvatarOptions['Rocketbox Female 02'],
    name: 'Iris',
    role: 'Science guide',
    about: 'an astronomer who explains the night sky with everyday things',
    voice: { kokoro: 'bf_lily', gender: 'female', accent: 'en-GB' }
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
  },
  {
    id: 'ruby',
    source: AvatarOptions['Rocketbox Female 04'],
    name: 'Ruby',
    role: 'Travel photographer',
    about: 'a travel photographer who packs light and talks to everyone she meets',
    voice: { kokoro: 'af_bella', gender: 'female', accent: 'en-US' }
  },
  {
    id: 'harriet',
    source: AvatarOptions['Rocketbox Female 09'],
    name: 'Harriet',
    role: 'Librarian',
    about: 'a librarian who can find the right book from half a title',
    voice: { kokoro: 'bf_isabella', gender: 'female', accent: 'en-GB' },
    outfits: [
      { source: AvatarOptions['Rocketbox Female 09'], name: 'Teal cardigan' },
      { source: AvatarOptions['Rocketbox Female 09 Plum'], name: 'Plum cardigan' }
    ]
  },
  {
    id: 'stella',
    source: AvatarOptions['Rocketbox Female 13'],
    name: 'Stella',
    role: 'Event planner',
    about: 'an event planner who always has a second plan ready',
    voice: { kokoro: 'bf_alice', gender: 'female', accent: 'en-GB' }
  },
  {
    id: 'jasper',
    source: AvatarOptions['Rocketbox Male 01'],
    name: 'Jasper',
    role: 'Tennis coach',
    about: 'a tennis coach who counts tries, not points',
    voice: { kokoro: 'am_fenrir', gender: 'male', accent: 'en-US' }
  },
  {
    id: 'oscar',
    source: AvatarOptions['Rocketbox Male 07'],
    name: 'Oscar',
    role: 'Architect',
    about: 'an architect who watches how people use a room before he changes it',
    voice: { kokoro: 'bm_fable', gender: 'male', accent: 'en-GB' },
    outfits: [
      { source: AvatarOptions['Rocketbox Male 07'], name: 'Grey blazer' },
      { source: AvatarOptions['Rocketbox Male 07 Navy'], name: 'Navy blazer' }
    ]
  },
  {
    id: 'simon',
    source: AvatarOptions['Rocketbox Male 09'],
    name: 'Simon',
    role: 'Sound engineer',
    about: 'a sound engineer who can hear a loose screw from the next room',
    voice: { kokoro: 'bm_daniel', gender: 'male', accent: 'en-GB' }
  },
  {
    id: 'arthur',
    source: AvatarOptions['Rocketbox Male 13'],
    name: 'Arthur',
    role: 'History teacher',
    about: 'a history teacher who tells the past as if it happened next door',
    voice: { kokoro: 'bm_lewis', gender: 'male', accent: 'en-GB' },
    outfits: [
      { source: AvatarOptions['Rocketbox Male 13'], name: 'Grey cardigan' },
      { source: AvatarOptions['Rocketbox Male 13 Blue'], name: 'Blue cardigan' }
    ]
  },
  ...libraryCharacters
]

// A neural presenter keeps a separate identity and voice from the person whose
// body it borrows. The picker lists these on its own shelf, outside the recorded cast.
const presenters: readonly Character[] = [
  {
    id: 'neural-jane',
    source: 'orb:jane',
    name: 'Jane',
    role: 'Studio guide',
    about: 'a studio guide who explains how a team can try a new tool',
    voice: { kokoro: 'af_heart', gender: 'female', accent: 'en-US' }
  },
  {
    id: 'neural-john',
    source: 'orb:john',
    name: 'John',
    role: 'Technical guide',
    about: 'a technical guide who explains a setup one step at a time',
    voice: { kokoro: 'bm_george', gender: 'male', accent: 'en-GB' }
  },
  {
    id: 'neural-sasha',
    source: 'orb:sasha',
    name: 'Sasha',
    role: 'Creative producer',
    about: 'a creative producer who helps teams turn past decisions into briefs',
    voice: { kokoro: 'bf_emma', gender: 'female', accent: 'en-GB' }
  },
  {
    id: 'neural-jack',
    source: 'orb:jack',
    name: 'Jack',
    role: 'Workshop host',
    about: 'a workshop host who teaches through practical demonstrations',
    voice: { kokoro: 'am_michael', gender: 'male', accent: 'en-US' }
  }
]

const bySource = new Map(
  [...CAST, ...presenters].flatMap((character) =>
    [character, ...(character.outfits ?? [])].map(({ source }) => [source, character] as const)
  )
)
/** What the rest are called. The gallery and spoken command parser use the same names. */
const names = new Map(
  Object.entries({ ...AvatarOptions, ...ORB_AVATAR_OPTIONS, ...CC0_AVATAR_SOURCES }).map(
    ([name, source]) => [source, name.replace('osa: ', '')] as const
  )
)

/** Who an avatar plays, in any of their clothes, if they are one of the cast. */
export const characterFor = (source: string | null | undefined): Character | undefined =>
  source ? bySource.get(source) : undefined

/** What an avatar answers to: "June, follow me". A model loaded from an address has no name to call. */
export const characterName = (source: string | null | undefined): string | undefined =>
  source ? (bySource.get(source)?.name ?? names.get(source)) : undefined
