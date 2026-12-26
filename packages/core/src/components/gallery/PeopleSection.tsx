import { useSimpleStore } from '@hexafield/simple-store/react'

import { characterName } from '../../services/characters'
import { AvatarPicker } from '../control/AvatarPicker'
import { AvatarState, setSelectedAvatarModel } from '../scene/avatar/avatarState'
import type { GalleryProps } from './Gallery'

export function PeopleSection({ scene, duet }: GalleryProps) {
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  return (
    <>
      {duet && (
        <ul>
          <li>
            <a href="?duet=1">
              <strong>Two voices</strong>
              <small>Cast two presenters and play a conversation.</small>
            </a>
          </li>
        </ul>
      )}
      <AvatarPicker current={selectedModel} host={characterName(scene.host)} onChoose={setSelectedAvatarModel} />
    </>
  )
}
