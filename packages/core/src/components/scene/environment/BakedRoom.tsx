import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Suspense, useMemo } from 'react'
import type { Mesh, MeshBasicMaterial, Object3D } from 'three'
import { EnvironmentBoundary } from './StudioEnvironment'
import type { BakedRoomSpec, RoomLight } from './scenes/sceneSpec'

function Light(light: RoomLight) {
  if (light.kind === 'sky') return <hemisphereLight args={[light.color, light.ground, light.intensity]} />
  if (light.kind === 'sun')
    return <directionalLight color={light.color} intensity={light.intensity} position={[...light.from]} />
  return (
    <pointLight
      color={light.color}
      intensity={light.intensity}
      distance={light.reach}
      position={[...light.at]}
    />
  )
}

function Walls({ model }: Pick<BakedRoomSpec, 'model'>) {
  const { scene } = useGLTF(model)
  const [room, turning] = useMemo(() => {
    const copy = scene.clone(true)
    const spins: Object3D[] = []
    copy.traverse((node) => {
      if (node.userData.spin) spins.push(node)
      const material = (node as Mesh).material as MeshBasicMaterial | undefined
      if (!material?.map) return
      // The texture holds light brighter than white by keeping all of it that many times darker.
      material.color.setScalar(material.userData.headroom ?? 1)
      material.map.anisotropy = 8
    })
    return [copy, spins]
  }, [scene])
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), [])
  useFrame((_, dt) => {
    if (still.matches) return
    for (const node of turning) {
      const [x, y, z] = node.userData.spin as [number, number, number]
      const t = Math.min(dt, 0.1)
      node
        .rotateX(x * t)
        .rotateY(y * t)
        .rotateZ(z * t)
    }
  })
  return <primitive object={room} dispose={null} />
}

/** A room from `scripts/rooms`: one mesh with its light baked into one texture, and whatever in it turns. */
export function BakedRoom({ model, lights }: BakedRoomSpec) {
  return (
    <>
      {lights.map((light, i) => (
        <Light key={i} {...light} />
      ))}
      <EnvironmentBoundary fallback={null}>
        <Suspense fallback={null}>
          <Walls model={model} />
        </Suspense>
      </EnvironmentBoundary>
    </>
  )
}
