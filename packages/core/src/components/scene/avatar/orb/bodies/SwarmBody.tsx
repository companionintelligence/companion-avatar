import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import { seededRandom } from '../orbRandom'
import { ORB_BLENDING, type OrbBodyProps } from '../orbUniforms'
import { VoiceTrail } from '../voiceTrail'
import { SWARM_FRAGMENT, SWARM_HEART_FRAGMENT, SWARM_HEART_VERTEX, SWARM_VERTEX } from './swarmShaders'

const COUNT = 90000
const LANES = 170

function swarmGeometry(count: number): THREE.BufferGeometry {
  const random = seededRandom(0x00a9a7)
  const seats = new Float32Array(count * 3)
  const birds = new Float32Array(count * 2)
  const laned = Math.floor(count * 0.7)
  const lanes = Array.from({ length: LANES }, () => ({ light: random(), shift: random() - 0.5, width: 0.05 + 0.5 * random() ** 2 }))
  const perLane = laned / LANES
  for (let i = 0; i < count; i++) {
    const free = i >= laned
    const lane = Math.min(LANES - 1, Math.floor(i / perLane))
    const step = (i % perLane) / perLane
    const spread = random() + random() - 1
    const x = free ? random() : (step + (0.6 * random()) / perLane + lane * 0.618) % 1
    const y = free ? random() : (lane + 0.5 + 0.7 * lanes[lane].shift + lanes[lane].width * spread) / LANES
    seats.set([x, y, free ? (random() * 2 - 1) * 2 : 0.15 * (random() * 2 - 1)], i * 3)
    birds.set([free ? random() : lanes[lane].light, random()], i * 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(seats, 3))
  geometry.setAttribute('aBird', new THREE.BufferAttribute(birds, 2))
  return geometry
}

const toVisitor = new THREE.Vector3()

export default function SwarmBody({ uniforms, detail }: OrbBodyProps) {
  const root = useRef<THREE.Group>(null)
  const count = Math.round(COUNT * detail)
  const flock = useMemo(() => swarmGeometry(count), [count])
  const trail = useMemo(() => new VoiceTrail(), [])
  useEffect(() => () => flock.dispose(), [flock])
  useEffect(() => () => trail.texture.dispose(), [trail])
  const own = useMemo(
    () => ({
      ...uniforms,
      uGrain: { value: 0.0009 / Math.sqrt(detail) },
      uHead: { value: new THREE.Vector2(-0.6, 0) },
      uTail: { value: new THREE.Vector2(-0.3, 0) },
      uNow: { value: new THREE.Vector4() },
      uTrail: { value: trail.texture },
      uLive: { value: new THREE.Color('#58ebbf') },
      uHeart: { value: new THREE.Color('#e8a24a') }
    }),
    [uniforms, detail, trail]
  )

  useFrame(({ camera }, delta) => {
    const seconds = Math.min(delta, 0.1)
    trail.update(uniforms, seconds)
    own.uNow.value.fromArray(trail.now)
    if (!root.current) return
    root.current.worldToLocal(camera.getWorldPosition(toVisitor))
    const attend = Math.min(1, uniforms.uListen.value + uniforms.uSpeak.value)
    const flow = uniforms.uFlow.value
    const yaw = Math.atan2(toVisitor.x, toVisitor.z) + (1 - attend) * (-0.62 + 0.14 * Math.sin(flow * 0.31)) + 0.1 * attend * Math.sin(flow * 0.4)
    const pitch = Math.atan2(toVisitor.y, Math.hypot(toVisitor.x, toVisitor.z)) + (1 - attend) * (0.02 + 0.08 * Math.sin(flow * 0.23)) + 0.05 * Math.sin(flow * 0.33)
    const quick = 1 - Math.exp(-(1.5 + 6 * attend) * seconds)
    const slow = 1 - Math.exp(-1.6 * seconds)
    own.uHead.value.x += (yaw - own.uHead.value.x) * quick
    own.uHead.value.y += (pitch - own.uHead.value.y) * quick
    own.uTail.value.x += (0.45 * own.uHead.value.x - own.uTail.value.x) * slow
    own.uTail.value.y += (0.3 * own.uHead.value.y - own.uTail.value.y) * slow
  })

  return (
    <group ref={root}>
      <points geometry={flock} renderOrder={11} frustumCulled={false}>
        <shaderMaterial vertexShader={SWARM_VERTEX} fragmentShader={SWARM_FRAGMENT} uniforms={own} {...ORB_BLENDING} depthWrite />
      </points>
      <mesh renderOrder={12} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial vertexShader={SWARM_HEART_VERTEX} fragmentShader={SWARM_HEART_FRAGMENT} uniforms={own} {...ORB_BLENDING} />
      </mesh>
    </group>
  )
}
