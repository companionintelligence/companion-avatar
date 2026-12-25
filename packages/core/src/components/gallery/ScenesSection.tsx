import { characterName } from '../../services/characters'
import { SCENES } from '../scene/environment/scenes'
import type { GalleryProps } from './Gallery'
import { addressOf, titleOf } from './galleryContent'

export function ScenesSection({ scene }: GalleryProps) {
  return (
    <>
      <p>Opening a scene starts a new conversation.</p>
      <ul className="gallery-scenes">
        {SCENES.map((each) => (
          <li key={each.id}>
            <a href={addressOf(each, 'scenes')} aria-current={each.id === scene.id ? 'page' : undefined}>
              <img
                src={`/assets/environments/${each.id}/card.webp`}
                alt=""
                width={640}
                height={400}
                loading="lazy"
                onError={(event) => (event.currentTarget.hidden = true)}
              />
              <strong>{titleOf(each)}</strong>
              <small>{each.about}</small>
              {each.host && <small>With {characterName(each.host)}</small>}
            </a>
          </li>
        ))}
      </ul>
    </>
  )
}
