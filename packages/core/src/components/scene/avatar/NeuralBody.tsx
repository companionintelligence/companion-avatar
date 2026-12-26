import { createPortal } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo } from 'react'
import type { Object3D } from 'three'
import { OrbAvatar, type OrbAvatarProps } from './orb/OrbAvatar'
import { scalp } from './neuralScalp'
import { fitHead, headBasis } from './neuralBodyFit'

/** Let the normal body rig animate the eyes' anchor. This also works when a reach bends the spine
 * and when the stage is being scaled or placed in XR. */
export function NeuralBody({
  scene,
  source,
  ttsService,
  female
}: Pick<OrbAvatarProps, 'source' | 'ttsService'> & { scene: Object3D; female: boolean }) {
  const { cap, map, short, hair, skin } = useMemo(() => scalp(source), [source])
  useEffect(
    () => () => {
      cap.dispose()
      map.dispose()
    },
    [cap, map]
  )
  const bone = useMemo(() => scene.getObjectByName('Bip01_Head'), [scene])
  const rotation = useMemo(() => headBasis(female).invert(), [female])
  useLayoutEffect(() => bone && fitHead(scene, bone, female), [scene, bone, female])
  if (!bone) throw new Error('No head joint on the selected Gaussian body.')
  return createPortal(
    <group quaternion={rotation} name="Portrait joint">
      <group position={[0, -0.007, 0.024]} scale={female ? 0.89 : 0.98}>
        <mesh geometry={cap} castShadow>
          <meshStandardMaterial map={map} roughness={0.88} />
        </mesh>
        <mesh position={[0, -0.003, -0.029]} scale={[0.047, 0.076, 0.042]} castShadow>
          <sphereGeometry args={[1, 28, 20]} />
          <meshBasicMaterial color={skin} toneMapped={false} />
        </mesh>
        {!short && (
          <mesh position={[0, 0.074, -0.086]} scale={[0.044, 0.046, 0.04]} castShadow>
            <sphereGeometry args={[1, 28, 20]} />
            <meshStandardMaterial color={hair} map={map} roughness={0.95} />
          </mesh>
        )}
        <OrbAvatar source={source} ttsService={ttsService} mounted />
      </group>
    </group>,
    bone
  )
}
