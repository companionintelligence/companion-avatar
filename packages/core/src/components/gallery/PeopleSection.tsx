import { useSimpleStore } from '@hexafield/simple-store/react'

import { characterName } from '../../services/characters'
import { AvatarPicker } from '../control/AvatarPicker'
import { AvatarState, setSelectedAvatarModel } from '../scene/avatar/avatarState'
import type { GalleryProps } from './Gallery'

export function PeopleSection({ scene }: GalleryProps) {
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  return (
    <AvatarPicker
      current={selectedModel}
      host={characterName(scene.host)}
      onChoose={setSelectedAvatarModel}
    />
  )
}
