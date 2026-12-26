import { useSimpleStore } from '@hexafield/simple-store/react'
import { lazy, Suspense } from 'react'
import { LocalRoomState } from './localRoomState'

const Cloud = lazy(() =>
  import('./GaussianCloud').then((module) => ({
    default: module.GaussianCloud
  }))
)

/** The original floor, walking instructions and guide remain those of the empty Studio. */
export function LocalRoom() {
  const [{ data, x, y, z, scale, up, yaw }] = useSimpleStore(LocalRoomState)
  if (!data) return null
  return (
    <Suspense fallback={null}>
      <group
        name="Gaussian scene"
        position={[x, y, z]}
        rotation-y={(yaw * Math.PI) / 180}
        scale={Math.pow(2, scale)}
      >
        <group rotation-x={up === 'z' ? -Math.PI / 2 : up === '-y' ? Math.PI : 0}>
          <Cloud data={data} />
        </group>
      </group>
    </Suspense>
  )
}
