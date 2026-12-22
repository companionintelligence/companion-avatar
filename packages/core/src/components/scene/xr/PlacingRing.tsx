import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Shape, type Group, type MeshBasicMaterial } from 'three'
import { FootShadow } from '../stage/StageMarks'
import type { Placement } from './placement'
import { toOrigin, type Ground } from './visitor'

const [open, blocked] = ['#5fd6c4', '#ff8a73']

/** An arrow head just outside the ring. Drawn on its back, it points to the front once laid on the floor. */
function pointer(): Shape {
  const shape = new Shape()
  shape.moveTo(0, -0.52)
  shape.lineTo(0.13, -0.36)
  shape.lineTo(0, -0.4)
  shape.lineTo(-0.13, -0.36)
  shape.closePath()
  return shape
}

/** Where the avatar would stand: a ring over its shadow there, and an arrow for the way it would face. */
export function PlacingRing({
  placement,
  ground,
  lost
}: {
  placement: Placement
  ground: Ground
  lost: () => boolean
}) {
  const mark = useRef<Group>(null)
  const ring = useRef<MeshBasicMaterial>(null)
  const arrow = useRef<MeshBasicMaterial>(null)
  const head = useMemo(pointer, [])
  useFrame(() => {
    const { spot, state } = placement
    if (!mark.current) return
    mark.current.visible = state === 'placing' && !!spot && !lost()
    if (!spot) return
    const { x, z } = toOrigin(ground.origin, spot)
    mark.current.position.set(x, 0.004 - ground.origin.y, z)
    mark.current.rotation.y = spot.yaw - ground.origin.yaw
    for (const material of [ring.current, arrow.current]) material?.color.set(spot.free ? open : blocked)
  }, -18)
  const look = { transparent: true, depthWrite: false, toneMapped: false }
  return (
    <group ref={mark} name="placing-ring" visible={false} pointerEvents="none">
      <FootShadow faint />
      <mesh rotation-x={-Math.PI / 2} position-y={0.014} renderOrder={2}>
        <ringGeometry args={[0.27, 0.31, 64]} />
        <meshBasicMaterial ref={ring} {...look} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.014} renderOrder={2}>
        <shapeGeometry args={[head]} />
        <meshBasicMaterial ref={arrow} {...look} />
      </mesh>
    </group>
  )
}
