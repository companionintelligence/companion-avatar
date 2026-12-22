import { useXR } from '@react-three/xr'
import type { ComponentType } from 'react'
import type { EnvironmentPreset } from '../environmentTypes'
import { roomName } from './sceneSpec'
import { sceneFor } from '.'
import { BakedRoom } from '../BakedRoom'
import { Bay07 } from '../Bay07'
import { DatacenterDiorama } from '../DatacenterDiorama'
import { Effects } from '../Effects'

/** The rooms with a component of their own. The rest are drawn from their `baked` file, and the studio is empty. */
const rooms: Partial<Record<EnvironmentPreset, ComponentType>> = {
  retrofutura: Bay07,
  'datacenter-1970s': DatacenterDiorama
}

/**
 * The room around the avatar, with its own lights. In augmented reality the visitor's own room is the scene,
 * so this one is put away, and is back at once when they leave.
 */
export function Room({ id }: { id: EnvironmentPreset }) {
  const real = useXR((state) => state.mode === 'immersive-ar')
  const Walls = rooms[id]
  const scene = sceneFor(id)
  const { baked, effects } = scene
  return Walls || baked ? (
    <group name={roomName} visible={!real}>
      {Walls ? <Walls /> : <BakedRoom {...baked!} />}
      {effects && <Effects scene={scene} />}
    </group>
  ) : null
}
