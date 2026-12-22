import type { Ref } from 'react'
import type { DirectionalLight, HemisphereLight, Light, PointLight } from 'three'
import type { RoomLight } from './scenes/sceneSpec'

/** One of a room's lights on the avatar. */
export function RoomLamp({ ref, ...light }: RoomLight & { ref?: Ref<Light> }) {
  if (light.kind === 'sky')
    return (
      <hemisphereLight
        ref={ref as Ref<HemisphereLight>}
        args={[light.color, light.ground, light.intensity]}
      />
    )
  if (light.kind === 'sun')
    return (
      <directionalLight
        ref={ref as Ref<DirectionalLight>}
        color={light.color}
        intensity={light.intensity}
        position={[...light.from]}
      />
    )
  return (
    <pointLight
      ref={ref as Ref<PointLight>}
      color={light.color}
      intensity={light.intensity}
      distance={light.reach}
      position={[...light.at]}
    />
  )
}
