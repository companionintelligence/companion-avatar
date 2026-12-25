import { AvatarOptions } from '../../components/scene/avatar/AvatarOptions'
import { CC0_AVATAR_SOURCES } from '../../components/scene/avatar/cc0Avatars'
import { ORB_AVATAR_OPTIONS } from '../../components/scene/avatar/orb/orbCatalog'
import { CAST, characterFor, characterName } from './characters'

/** An avatar to choose, as a list shows it. */
export interface Choice {
  source: string
  name: string
  /** Under the name: a job, or what to know before choosing. */
  note?: string
}

export interface Shelf {
  title: string
  avatars: readonly Choice[]
}

/**
 * Avatars with less in their faces than the rest. Their files name expressions and bind them to nothing; vrmPrepare.ts
 * binds Erik's to the few shapes that he has.
 */
const limits: Readonly<Record<string, string>> = {
  [AvatarOptions.Scout]: 'Body motion only',
  [AvatarOptions.Erik]: 'Basic mouth motion',
  [AvatarOptions.Mira]: 'Body motion only'
}

const choices = (avatars: Readonly<Record<string, string>>, note?: string): Choice[] =>
  Object.values(avatars).map((source) => ({
    source,
    name: characterName(source) ?? source,
    note: note ?? limits[source]
  }))

const cast: Choice[] = CAST.map(({ source, name, role }) => ({ source, name, note: role }))
const isCompanion = ({ source }: Choice) => source === AvatarOptions.Companion
const others = choices(AvatarOptions).filter(({ source }) => !characterFor(source))
/** The VRM avatars are drawn, all but Aria. */
const isDrawn = ({ source }: Choice) => source.endsWith('.vrm') && source !== AvatarOptions.Aria

/** Every avatar there is to choose, each once, in the groups the settings show them in. */
export const ROSTER: readonly Shelf[] = [
  { title: 'People', avatars: cast.filter((avatar) => !isCompanion(avatar)) },
  { title: 'Companion and shapes', avatars: [...cast.filter(isCompanion), ...choices(ORB_AVATAR_OPTIONS)] },
  { title: 'More people', avatars: others.filter((avatar) => !isDrawn(avatar)) },
  {
    title: 'Illustrated',
    avatars: [...others.filter(isDrawn), ...choices(CC0_AVATAR_SOURCES, 'Needs a connection')]
  }
]

/**
 * The picture of an avatar that comes with the app. scripts/avatars/portraits.mjs takes them. They are cached for a
 * year, so a new set needs a new folder.
 */
export const portraitOf = (source: string): string | undefined =>
  characterName(source) && !source.startsWith('https:')
    ? `/assets/avatars/portraits-02/${source.replace(/^.*\/|\.(glb|vrm)$/g, '').replace(':', '-')}.webp`
    : undefined
