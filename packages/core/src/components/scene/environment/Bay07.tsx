import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Suspense, useMemo } from 'react'
import { EnvironmentBoundary } from './StudioEnvironment'

function TapeRoom() {
  const { scene } = useGLTF('/assets/environments/bay07-01.glb')
  const room = useMemo(() => scene.clone(true), [scene])
  const reels = useMemo(
    () => room.children.map((mount) => mount.children[0]).filter((node) => node?.name.startsWith('Rotor')),
    [room]
  )
  const motion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), [])
  useFrame(({ clock }, dt) => {
    if (motion.matches) return
    reels.forEach((reel, i) => {
      const phase = clock.elapsedTime * 0.86 + Math.floor(i / 2) * 2.1
      reel.rotation.z -= Math.min(dt, 0.08) * (1.7 + 0.25 * (i % 2)) * Math.max(0, Math.sin(phase))
    })
  })
  return <primitive object={room} rotation-y={-0.185} dispose={null} />
}

export function Bay07() {
  return (
    <>
      <pointLight position={[-1.45, 1.92, 0.32]} intensity={1.35} distance={3.3} color="#ffd099" />
      <pointLight position={[1.25, 1.35, 0.2]} intensity={0.66} distance={2.7} color="#80ffdc" />
      <hemisphereLight args={['#fff0c9', '#b57959', 0.58]} />
      <directionalLight position={[-2, 3, -2]} intensity={1.12} color="#ffcca0" />
      <EnvironmentBoundary fallback={null}>
        <Suspense fallback={null}>
          <TapeRoom />
        </Suspense>
      </EnvironmentBoundary>
    </>
  )
}
