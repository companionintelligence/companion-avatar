import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import { seededRandom } from '../orbRandom'
import {
  ORB_BILLBOARD_VERTEX,
  ORB_CORE_FRAGMENT,
  ORB_CORE_VERTEX,
  ORB_HALO_FRAGMENT,
  ORB_MOTES_FRAGMENT,
  ORB_MOTES_VERTEX,
  ORB_RINGS_FRAGMENT
} from '../orbShaders'
import { ORB_BLENDING, type OrbBodyProps } from '../orbUniforms'

/** Radius of the ball, metres: about a head's. */
const CORE_RADIUS = 0.085
/** Width of the halo, metres. */
const HALO_SIZE = 0.5
/** Width of the rings, metres. A ring starts at the ball's edge and spreads to about three times its radius. */
const RING_SIZE = 0.52
const MOTE_COUNT = 72

function moteGeometry(): THREE.BufferGeometry {
  const random = seededRandom(0x0a6358)
  const positions = new Float32Array(MOTE_COUNT * 3)
  const seeds = new Float32Array(MOTE_COUNT * 4)
  for (let i = 0; i < MOTE_COUNT; i++) {
    // An even spread of directions over the sphere.
    const z = random() * 2 - 1
    const angle = random() * Math.PI * 2
    const ring = Math.sqrt(1 - z * z)
    positions.set([ring * Math.cos(angle), z, ring * Math.sin(angle)], i * 3)
    seeds.set([random(), random(), random(), random()], i * 4)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  return geometry
}

/** The ball of light: a glass shell with filaments inside, a halo, speech rings, and motes around it. */
export default function BallBody({ uniforms }: OrbBodyProps) {
  const coreRef = useRef<THREE.Mesh>(null)
  const haloRef = useRef<THREE.Mesh>(null)
  const motes = useMemo(moteGeometry, [])
  useEffect(() => () => motes.dispose(), [motes])

  useFrame(() => {
    const scale = uniforms.uScale.value
    coreRef.current?.scale.setScalar(CORE_RADIUS * scale)
    haloRef.current?.scale.setScalar(HALO_SIZE * (0.92 + 0.08 * scale + 0.1 * uniforms.uVoice.value))
  })

  return (
    <>
      <mesh ref={haloRef} scale={HALO_SIZE} renderOrder={10}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          vertexShader={ORB_BILLBOARD_VERTEX}
          fragmentShader={ORB_HALO_FRAGMENT}
          uniforms={uniforms}
          {...ORB_BLENDING}
        />
      </mesh>
      <mesh ref={coreRef} scale={CORE_RADIUS} renderOrder={11}>
        <sphereGeometry args={[1, 48, 32]} />
        <shaderMaterial
          vertexShader={ORB_CORE_VERTEX}
          fragmentShader={ORB_CORE_FRAGMENT}
          uniforms={uniforms}
          side={THREE.BackSide}
          {...ORB_BLENDING}
        />
      </mesh>
      <mesh scale={RING_SIZE} renderOrder={12}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          vertexShader={ORB_BILLBOARD_VERTEX}
          fragmentShader={ORB_RINGS_FRAGMENT}
          uniforms={uniforms}
          {...ORB_BLENDING}
        />
      </mesh>
      <points geometry={motes} scale={CORE_RADIUS} renderOrder={13} frustumCulled={false}>
        <shaderMaterial
          vertexShader={ORB_MOTES_VERTEX}
          fragmentShader={ORB_MOTES_FRAGMENT}
          uniforms={uniforms}
          {...ORB_BLENDING}
        />
      </points>
    </>
  )
}
