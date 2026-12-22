import { useSimpleStore } from '@hexafield/simple-store/react'
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Vector3, type Group, type Light } from 'three'
import type { Thing } from '@ci-avatar/engine/walk'
import { ConversationStatusState } from '../../../services/conversation/conversationStatus'
import { StageState, type StageStatus } from '../../../services/stage'
import { playLoop, type LoopSound, type Playing } from '../../../services/stage/loopSound'
import { RoomLamp } from './RoomLamp'
import type { Effect, SceneSpec } from './scenes/sceneSpec'

/** How much of its own volume a sound keeps while the avatar talks over it. */
const under = 0.3

function Sound({ sound, at }: { sound: LoopSound; at: Thing['at'] }) {
  const place = useRef<Group>(null)
  const playing = useRef<Playing>(undefined)
  const talking = useRef(false)
  useEffect(() => {
    const now = playLoop(sound, place.current!.getWorldPosition(new Vector3()))
    playing.current = now
    talking.current = false
    return now.stop
  }, [sound])
  useFrame(() => {
    const speaking = ConversationStatusState.get().status === 'speaking'
    if (speaking === talking.current) return
    talking.current = speaking
    playing.current?.level(speaking ? under : 1)
  })
  return <group ref={place} position={[...at]} />
}

/** The light stays in the scene while it is off, because a scene with another light in it compiles every material anew. */
function Glow({ light, on }: { light: NonNullable<Effect['light']>; on: boolean }) {
  const lamp = useRef<Light>(null)
  useFrame((_, dt) => {
    const { current } = lamp
    if (!current) return
    const wanted = on ? light.intensity : 0
    current.intensity += (wanted - current.intensity) * Math.min(1, dt * 4)
  })
  return <RoomLamp ref={lamp} {...light} intensity={0} />
}

/** The light and the sound of the things in a scene that are on. What moves or lights up is in the room itself. */
export function Effects({ scene }: { scene: SceneSpec }) {
  const [{ using }] = useSimpleStore(StageState) as [StageStatus, unknown]
  return scene.stage.things.map(({ id, at }) => {
    const effect = scene.effects?.[id]
    if (!effect) return null
    const on = using.includes(id)
    return (
      <group key={id}>
        {effect.light && <Glow light={effect.light} on={on} />}
        {effect.sound && on && <Sound sound={effect.sound} at={at} />}
      </group>
    )
  })
}
