import { useSimpleStore } from '@hexafield/simple-store/react'

import { characterName } from '../../services/characters'
import { AvatarPicker } from '../control/AvatarPicker'
import { AvatarState, setSelectedAvatarModel } from '../scene/avatar/avatarState'
import type { GalleryProps } from './Gallery'

export function PeopleSection({ scene }: GalleryProps) {
  const [{ selectedModel, failedModel }] = useSimpleStore(AvatarState)
  return (
    <>
      {failedModel && <p role="alert">That avatar could not be loaded. Here is the usual one instead.</p>}
      <AvatarPicker
        current={selectedModel}
        host={characterName(scene.host)}
        onChoose={setSelectedAvatarModel}
      />
    </>
  )
}
