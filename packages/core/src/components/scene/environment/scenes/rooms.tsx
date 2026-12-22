import { useXR } from '@react-three/xr'
import type { ComponentType } from 'react'
import type { EnvironmentPreset } from '../environmentTypes'
import { roomName } from './sceneSpec'
import { Bay07 } from '../Bay07'
import { DatacenterDiorama } from '../DatacenterDiorama'

/** What draws each scene. The studio draws nothing. */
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
  return Walls ? (
    <group name={roomName} visible={!real}>
      <Walls />
    </group>
  ) : null
}
