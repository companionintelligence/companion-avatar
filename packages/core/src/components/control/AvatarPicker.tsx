import { Check, ChevronRight, Search, UserRound } from 'lucide-react'
import { useId, useState } from 'react'

import { NeuralHeads } from './NeuralHeads'
import { localHeads } from '../scene/splats/localHeads'
import { ROSTER, characterFor, portraitOf, type Choice } from '../../services/characters'

// Match whole word starts. A query for “male” must not include “female”.
// Accept the upstream ID (Pilot_Male_01) as well as an in-app name or role.
const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
const index = ROSTER.flatMap(({ avatars, title }) =>
  avatars.map((avatar) => {
    const model = avatar.source.includes('/rocketbox/')
      ? 'Rocketbox ' + avatar.source.split('/').at(-1)?.split('.')[0]
      : ''
    return {
      avatar,
      tokens: words([avatar.name, avatar.note, model, title === 'Neural heads' ? 'neural splat gsplat' : ''].join(' '))
    }
  })
)
function matchingAvatars(query: string) {
  const terms = words(query)
  if (!terms.length) return []
  return index
    .filter(({ tokens }) => terms.every((term) => tokens.some((token) => token.startsWith(term))))
    .map(({ avatar }) => avatar)
}

interface AvatarPickerProps {
  /** The avatar on screen: a path, an orb, or the address of somebody's own model. */
  current: string
  /** Who belongs to the open scene, if anybody does. */
  host?: string
  onChoose: (source: string) => void
}

/** Their picture. A model from an address has none, and a picture may not load. */
function Portrait({ source }: { source: string }) {
  const picture = portraitOf(source)
  const [missing, setMissing] = useState<string>()
  return (
    <span className="avatar-portrait" aria-hidden>
      {picture && picture !== missing ? (
        <img src={picture} alt="" width={160} height={200} loading="lazy" onError={() => setMissing(picture)} />
      ) : (
        <UserRound size="45%" />
      )}
    </span>
  )
}

interface CardsProps {
  title: string
  avatars: readonly Choice[]
  chosen: string
  onChoose: (source: string) => void
}

/**
 * One card each, of which one can be chosen. Every group is a set of radio buttons of its own: Tab stops at the chosen
 * one of a set only, and inside a section that is shut it could not.
 */
function Cards({ title, avatars, chosen, onChoose }: CardsProps) {
  const set = useId()
  return (
    <div className="avatar-cards" role="radiogroup" aria-label={title}>
      {avatars.map(({ source, name, note }) => (
        <label key={source}>
          <input type="radio" name={set} checked={source === chosen} onChange={() => onChoose(source)} />
          <Portrait source={source} />
          {source === chosen && <Check className="avatar-check" size={18} aria-hidden />}
          <strong>{name}</strong> {note && <small>{note}</small>}
        </label>
      ))}
    </div>
  )
}

function Shelf({ open, lazy, ...cards }: CardsProps & { open: boolean; lazy?: boolean }) {
  const [mounted, setMounted] = useState(open || !lazy)
  return (
    <details
      open={open}
      onToggle={(event) => {
        if (event.currentTarget.open) setMounted(true)
      }}
    >
      <summary>
        <ChevronRight size={16} aria-hidden />
        {cards.title} <small>{cards.avatars.length}</small>
      </summary>
      {mounted && <Cards {...cards} />}
    </details>
  )
}

/** Who is on screen, their other clothes, and everybody else there is. */
export function AvatarPicker({ current, host, onChoose }: AvatarPickerProps) {
  const character = characterFor(current)
  const person = character?.source ?? current
  const shelf = ROSTER.find(({ avatars }) => avatars.some(({ source }) => source === person))
  const shown =
    shelf?.avatars.find(({ source }) => source === person) ?? localHeads.get().find((h) => h.source === person)
  // The section of the first choice, and not of each one after it: the cards must stay where they are under a finger.
  const [open, setOpen] = useState(shelf ?? ROSTER[0])
  const [query, setQuery] = useState('')
  const matches = query.trim() ? matchingAvatars(query) : undefined

  return (
    <div className="avatar-picker">
      <div className="avatar-now">
        <Portrait source={current} />
        <div>
          <strong>{shown?.name ?? 'Your own model'}</strong>
          <small>{shown ? shown.note : current}</small>
          {character && <p>{`${character.about[0].toUpperCase()}${character.about.slice(1)}.`}</p>}
          {character?.outfits && (
            <Cards title="Clothes" avatars={character.outfits} chosen={current} onChoose={onChoose} />
          )}
        </div>
      </div>
      {host && (
        <p>{host} is at home in this scene. Anyone else you choose takes over, until it is opened again.</p>
      )}
      <NeuralHeads current={current} onChoose={onChoose} />
      <label className="avatar-search">
        <Search size={16} aria-hidden />
        <input
          type="search"
          aria-label="Search avatars"
          placeholder="Name, role or model"
          value={query}
          onChange={(event) => {
            const next = event.target.value
            setQuery(next)
            if (!next.trim() && shelf) setOpen(shelf)
          }}
        />
      </label>
      {matches ? (
        <div>
          <p role="status">{matches.length ? `${matches.length} found` : 'No matching avatars.'}</p>
          {matches.length > 0 && (
            <Cards title="Matching avatars" avatars={matches} chosen={person} onChoose={onChoose} />
          )}
        </div>
      ) : (
        <div>
          {ROSTER.map((each) => (
            <Shelf key={each.title} {...each} open={each === open} chosen={person} onChoose={onChoose} />
          ))}
        </div>
      )}
    </div>
  )
}
