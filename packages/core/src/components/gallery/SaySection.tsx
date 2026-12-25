import { useSimpleStore } from '@hexafield/simple-store/react'

import { characterName } from '../../services/characters'
import { AvatarState, nobodyHere } from '../scene/avatar/avatarState'
import type { GalleryProps } from './Gallery'
import { SMALL_TALK, addressOf, ordersFor, questionsFor, talksFreely } from './galleryContent'
import { Group } from './Group'

export function SaySection(props: GalleryProps) {
  const { name, scene, agent } = props
  const free = talksFreely(props)
  const orders = nobodyHere(useSimpleStore(AvatarState)[0]) ? [] : ordersFor(scene)
  const groups = [...questionsFor(scene), ...orders, ...(free ? SMALL_TALK : SMALL_TALK.slice(0, 1))]
  return (
    <>
      <p>Press one to say it{name && ` to ${name}`}. All of these can be typed or spoken too.</p>
      {groups.map(({ title, phrases }) => (
        <Group key={title} title={title}>
          <ul className="gallery-phrases">
            {phrases.map((phrase) => (
              <li key={phrase}>
                <button type="button" onClick={() => agent.actions.submitMessage(phrase)}>
                  {phrase}
                </button>
              </li>
            ))}
          </ul>
        </Group>
      ))}
      {!free && (
        <p>
          {characterName(scene.host) ?? 'The guide'} keeps to a script here. For riddles, stories and more,{' '}
          <a href={addressOf({ id: 'none' }, 'say')}>open the studio</a>.
        </p>
      )}
    </>
  )
}
