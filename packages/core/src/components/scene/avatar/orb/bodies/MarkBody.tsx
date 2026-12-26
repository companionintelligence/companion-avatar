import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Group, MathUtils, Vector3 } from 'three'
import { RoundedBox } from '@react-three/drei'

import type { OrbBodyProps } from '../orbUniforms'
import { MarkMotion } from './markShape'

/** A palm-sized companion with a glazed face, enamel case and a little signal mast. */
export default function MarkBody({ uniforms, detail }: OrbBodyProps) {
  const head = useRef<Group>(null)
  const eyes = useRef<Group>(null)
  const mouth = useRef<Group>(null)
  const antenna = useRef<Group>(null)
  const motion = useMemo(() => new MarkMotion(), [])
  const viewer = useMemo(() => new Vector3(), [])
  const smooth = detail > 0.5 ? 5 : 3
  useFrame(({ camera }, dt) => {
    const body = head.current
    if (!body?.parent || !eyes.current || !mouth.current || !antenna.current) return
    body.parent.worldToLocal(viewer.setFromMatrixPosition(camera.matrixWorld))
    motion.step(uniforms, viewer, Math.min(0.1, dt))
    const phase = uniforms.uFlow.value
    const think = uniforms.uThink.value
    body.rotation.set(motion.pitch, motion.yaw, 0.13 * think + 0.035 * Math.sin(phase * 1.7))
    body.position.set(0, 0.006 * Math.sin(phase * 2) - 0.009, motion.lean)
    body.scale.setScalar(0.113 * MathUtils.smoothstep(uniforms.uOpacity.value, 0, 1) *
      (1 + 0.25 * (uniforms.uScale.value - 1)))
    eyes.current.scale.y = 1 - Math.max(-0.23, 0.92 * motion.shut)
    eyes.current.position.x = 0.09 * think * Math.sin(phase * 1.8)
    antenna.current.rotation.z = -0.15 + 0.12 * Math.sin(phase * 3) * (think + 0.15)
    mouth.current.children.forEach((bar, index) => {
      const energy = Math.max(uniforms.uVoice.value, motion.syllable)
      bar.scale.y = 1 + energy * (2.8 + 2 * Math.sin(phase * 10 + index * 1.8)) + think * (1 + Math.sin(phase * 4 - index))
    })
  })

  return (
    <group ref={head} scale={0}>
      <RoundedBox args={[1.87, 1.36, 1.18]} radius={0.49} smoothness={smooth}>
        <meshStandardMaterial color="#19a69c" emissive="#06463d" roughness={0.29} metalness={0.22} />
      </RoundedBox>
      <RoundedBox args={[1.76, 1.2, 0.63]} position-z={0.303} radius={0.31} smoothness={smooth}>
        <meshStandardMaterial color="#e2efe6" emissive="#3a5353" metalness={0.18} roughness={0.28} />
      </RoundedBox>
      <RoundedBox args={[1.55, 1.01, 0.53]} position-z={0.39} radius={0.26} smoothness={smooth}>
        <meshStandardMaterial color="#06162c" emissive="#071b29" roughness={0.2} metalness={0.4} toneMapped={false} />
      </RoundedBox>
      {[-1, 1].map((side) => (
        <group key={side} position-x={0.93 * side}>
          <RoundedBox args={[0.19, 0.56, 0.5]} radius={0.09} smoothness={3}>
            <meshStandardMaterial color="#183e48" emissive="#052c35" />
          </RoundedBox>
          <RoundedBox args={[0.12, 0.35, 0.055]} position-z={0.238} radius={0.027} smoothness={2}>
            <meshBasicMaterial color="#ffac69" toneMapped={false} />
          </RoundedBox>
        </group>
      ))}
      <group ref={eyes} position={[0, 0.09, 0.672]}>
        {[-1, 1].map((side) => (
          <mesh key={side} position-x={0.323 * side} scale-z={0.31}>
            <capsuleGeometry args={[0.092, 0.149, 6, 16]} />
            <meshBasicMaterial color="#82ffea" toneMapped={false} />
          </mesh>
        ))}
      </group>
      <group ref={mouth} position={[0, -0.224, 0.668]}>
        {[-2, -1, 0, 1, 2].map((i) => (
          <mesh key={i} position={[i * 0.059, i * i * 0.009, 0]}>
            <sphereGeometry args={[0.022, 10, 8]} />
            <meshBasicMaterial color="#8bfaf2" toneMapped={false} />
          </mesh>
        ))}
      </group>
      <group ref={antenna} position={[-0.36, 0.61, -0.02]}>
        <mesh position-y={0.16}>
          <cylinderGeometry args={[0.023, 0.037, 0.36, 10]} />
          <meshStandardMaterial color="#4a7787" />
        </mesh>
        <mesh position-y={0.34}>
          <sphereGeometry args={[0.089, 18, 12]} />
          <meshStandardMaterial color="#ffc889" emissive="#ff7033" toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}
