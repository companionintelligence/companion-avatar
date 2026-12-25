import { useFrame } from '@react-three/fiber'
import { Bvh, useGLTF } from '@react-three/drei'
import { Suspense, useMemo } from 'react'
import { EnvironmentBoundary } from './StudioEnvironment'

function TapeRoom() {
  const { scene } = useGLTF('/assets/environments/bay07-02.glb')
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
  // The search tree is for the camera's look behind it, as in `BakedRoom`.
  return (
    <Bvh firstHitOnly strategy={0} maxLeafTris={150}>
      <primitive object={room} rotation-y={-0.185} dispose={null} />
    </Bvh>
  )
}

export function Bay07() {
  return (
    <>
      <pointLight position={[-1.45, 1.92, 0.32]} intensity={1.35} distance={3.3} color="#ffd099" />
      {/* On the glass of the second screen. Out on the open floor it would shine into people. */}
      <pointLight position={[1.62, 1.12, -0.53]} intensity={0.5} distance={3} color="#80ffdc" />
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
