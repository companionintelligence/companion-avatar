import { AvatarOptions } from '../../components/scene/avatar/AvatarOptions'
import { CC0_AVATAR_SOURCES } from '../../components/scene/avatar/cc0Avatars'
import { ORB_AVATAR_OPTIONS, orbDesignFor } from '../../components/scene/avatar/orb/orbCatalog'
import { CAST, characterFor, characterName } from './characters'
import { libraryShelves } from './rocketboxCast'

/** An avatar to choose, as a list shows it. */
export interface Choice {
  source: string
  name: string
  /** Under the name: a job, or what to know before choosing. */
  note?: string
}

export interface Shelf {
  /** Larger collections can wait for their first visit before creating cards and images. */
  lazy?: boolean
  title: string
  avatars: readonly Choice[]
}

const choices = (avatars: Readonly<Record<string, string>>, note?: string): Choice[] =>
  Object.values(avatars).map((source) => ({
    source,
    name: characterName(source) ?? source,
    note
  }))

const cast: Choice[] = []
const additional = new Map<string, Choice[]>()
for (const { source, name, role } of CAST) {
  const person = { source, name, note: role }
  const shelf = libraryShelves.get(source)
  if (!shelf) cast.push(person)
  else {
    const people = additional.get(shelf) ?? []
    people.push(person)
    additional.set(shelf, people)
  }
}
const drawn = choices(ORB_AVATAR_OPTIONS)
const neural = ({ source }: Choice) => orbDesignFor(source).body === 'neural'
const others = choices(AvatarOptions).filter(({ source }) => !characterFor(source))
/** The VRM avatars are drawn, all but Aria. */
const isDrawn = ({ source }: Choice) => source.endsWith('.vrm') && source !== AvatarOptions.Aria

/** Every avatar there is to choose, each once, in the groups the settings show them in. */
export const ROSTER: readonly Shelf[] = [
  { title: 'People', avatars: cast },
  { title: 'Neural heads', avatars: drawn.filter(neural).map((choice) => ({
    ...choice, note: characterFor(choice.source)?.role ?? 'Gaussian portrait'
  })) },
  { title: 'Companion and shapes', avatars: drawn.filter(choice => !neural(choice)) },
  { title: 'More people', avatars: others.filter((avatar) => !isDrawn(avatar)) },
  {
    title: 'Illustrated',
    avatars: [...others.filter(isDrawn), ...choices(CC0_AVATAR_SOURCES, 'Needs a connection')]
  },
  ...Array.from(additional, ([title, avatars]) => ({
    title,
    avatars,
    lazy: true
  }))
]

const revision = (source: string) => (source === 'orb:companion' || source === 'orb:hologram' ? '-02' : '')

/**
 * The picture of an avatar that comes with the app. scripts/avatars/portraits.mjs takes them. They are cached for a
 * year, so a new set needs a new folder.
 */
export const portraitOf = (source: string): string | undefined =>
  characterName(source) && !source.startsWith('https:')
    ? `/assets/avatars/portraits-02/${source.replace(/^.*\/|\.(glb|vrm)$/g, '').replace(':', '-')}${revision(source)}.webp`
    : undefined
