import { Check, ChevronRight, UserRound } from 'lucide-react'
import { useId, useState } from 'react'

import { ROSTER, characterFor, portraitOf, type Choice } from '../../services/characters'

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

/** Who is on screen, their other clothes, and everybody else there is. */
export function AvatarPicker({ current, host, onChoose }: AvatarPickerProps) {
  const character = characterFor(current)
  const person = character?.source ?? current
  const shelf = ROSTER.find(({ avatars }) => avatars.some(({ source }) => source === person))
  const shown = shelf?.avatars.find(({ source }) => source === person)
  // The section of the first choice, and not of each one after it: the cards must stay where they are under a finger.
  const [open] = useState(shelf ?? ROSTER[0])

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
      <div>
        {ROSTER.map((each) => (
          <details key={each.title} open={each === open}>
            <summary>
              <ChevronRight size={16} aria-hidden />
              {each.title} <small>{each.avatars.length}</small>
            </summary>
            <Cards title={each.title} avatars={each.avatars} chosen={person} onChoose={onChoose} />
          </details>
        ))}
      </div>
    </div>
  )
}
