import { ArrowRight, Check } from 'lucide-react'
import { useId } from 'react'

import { characterName } from '../../services/characters'
import { SCENES, type SceneSpec } from '../scene/environment/scenes'
import type { GalleryProps } from './Gallery'
import { Group } from './Group'
import { addressOf, titleOf } from './galleryContent'

const isMuseum = (scene: SceneSpec) => scene.id.startsWith('museum-')
const museum = SCENES.filter(isMuseum)
const other = SCENES.filter((scene) => !isMuseum(scene))
const guide = museum[0]?.host

function SceneCard({ room, current }: { room: SceneSpec; current: boolean }) {
  const decade = isMuseum(room) ? room.id.slice('museum-'.length) : undefined
  const Icon = current ? Check : ArrowRight
  return (
    <li>
      <a href={addressOf(room, decade ? undefined : 'scenes')} aria-current={current ? 'page' : undefined}>
        <img
          src={`/assets/environments/${room.id}/card.webp`}
          alt=""
          width={640}
          height={400}
          loading="lazy"
          onError={(event) => (event.currentTarget.hidden = true)}
        />
        <strong>
          {decade && (
            <span className="gallery-decade">
              {decade}
              <Icon size={16} aria-hidden />
            </span>
          )}
          {titleOf(room)}
        </strong>
        <small>{room.about}</small>
        {!decade && room.host && <small>With {characterName(room.host)}</small>}
      </a>
    </li>
  )
}

export function ScenesSection({ scene }: GalleryProps) {
  const heading = useId()
  const card = (room: SceneSpec) => <SceneCard key={room.id} room={room} current={room.id === scene.id} />
  return (
    <>
      <p>Opening a scene starts a new conversation.</p>
      <div role="group" aria-labelledby={heading}>
        <div className="gallery-history-heading">
          <h3 id={heading}>Computer history</h3>
          {guide && <small>With {characterName(guide)}</small>}
        </div>
        <ul className="gallery-scenes">{museum.map(card)}</ul>
      </div>
      <Group title="Other scenes">
        <ul className="gallery-scenes">{other.map(card)}</ul>
      </Group>
    </>
  )
}
