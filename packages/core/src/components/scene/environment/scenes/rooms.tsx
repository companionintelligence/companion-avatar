import { useXR } from '@react-three/xr'
import { lazy, type ComponentType } from 'react'
import type { EnvironmentPreset } from '../environmentTypes'
import { roomName } from './sceneSpec'
import { sceneFor } from '.'
import { BakedRoom } from '../BakedRoom'
import { Bay07 } from '../Bay07'
import { DatacenterDiorama } from '../DatacenterDiorama'
import { LocalRoom } from '../../splats/LocalRoom'
import { Effects } from '../Effects'

const MuseumRoom = lazy(() => import('../museum/MuseumRoom').then(({ MuseumRoom }) => ({ default: MuseumRoom })))

/** The rooms with a component of their own. The others use a baked model or the Studio's local capture. */
const rooms: Partial<Record<EnvironmentPreset, ComponentType<{ small?: boolean }>>> = {
  'museum-1960s': () => <MuseumRoom era={0} />,
  'museum-1970s': () => <MuseumRoom era={1} />,
  'museum-1980s': () => <MuseumRoom era={2} />,
  'museum-1990s': () => <MuseumRoom era={3} />,
  retrofutura: Bay07,
  'gaussian-workshop': lazy(() =>
    import('../GaussianWorkshop').then((module) => ({
      default: module.GaussianWorkshop
    }))
  ),
  'datacenter-1970s': DatacenterDiorama
}

/**
 * The room around the avatar, with its own lights. In augmented reality the visitor's own room is the scene,
 * so this one is put away, and is back at once when they leave. `small` is for phones and tablets, where a room has a
 * smaller picture for them.
 */
export function Room({ id, small }: { id: EnvironmentPreset; small?: boolean }) {
  const real = useXR((state) => state.mode === 'immersive-ar')
  if (id === 'none') return real ? null : <LocalRoom />
  const Walls = rooms[id]
  const scene = sceneFor(id)
  const { baked, effects } = scene
  return Walls || baked ? (
    <group name={roomName} visible={!real}>
      {Walls ? <Walls small={small} /> : <BakedRoom {...baked!} />}
      {effects && <Effects scene={scene} />}
    </group>
  ) : null
}
