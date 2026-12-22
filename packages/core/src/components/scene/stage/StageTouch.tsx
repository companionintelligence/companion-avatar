import { useCursor } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import { ExtrudeGeometry, Shape, ShapeGeometry, type Group } from 'three'
import type { Point, Stage } from '@ci-avatar/engine/walk'
import { aimAt, direct, director } from '../../../services/stage'
import { wasDrag } from './onlooker'

/** High enough that a tap on a table is a tap on the table, and low enough to see over. */
const furniture = 1.3

/** A floor outline, drawn on its back so that it lies flat once turned over. */
const outline = (points: readonly Point[]) => {
  const shape = new Shape()
  points.forEach(({ x, z }, i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)))
  shape.closePath()
  return shape
}

/**
 * What can be tapped, clicked or pointed a headset's ray at: the floor to walk there, and each thing to be
 * shown it. A second tap on a thing the avatar is at starts it, or stops it. None of it is drawn. Furniture takes its own taps, so a tap on a desk is not one on the floor
 * behind it, and the avatar walks up to the desk.
 */
export function StageTouch({ stage }: { stage: Stage }) {
  const group = useRef<Group>(null)
  const [over, setOver] = useState<string>()
  useCursor(over !== undefined)

  const floor = useMemo(
    () => new ShapeGeometry(stage.floor.bounds.map(outline)).rotateX(-Math.PI / 2),
    [stage]
  )
  const blocks = useMemo(
    () =>
      stage.floor.objects.map((object) =>
        new ExtrudeGeometry(outline(object), { depth: furniture, bevelEnabled: false }).rotateX(-Math.PI / 2)
      ),
    [stage]
  )

  const walk = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (wasDrag(event) || !group.current) return
    const { x, z } = group.current.worldToLocal(event.point.clone())
    aimAt({ x, z })
    direct({ do: 'there' })
  }

  return (
    <group ref={group}>
      <mesh name="stage-floor" geometry={floor} visible={false} onClick={walk} />
      {blocks.map((block, i) => (
        <mesh key={i} geometry={block} visible={false} onClick={walk} />
      ))}
      {stage.floor.circles.map((circle, i) => (
        <mesh key={i} position={[circle.x, furniture / 2, circle.z]} visible={false} onClick={walk}>
          <cylinderGeometry args={[circle.radius, circle.radius, furniture, 16]} />
        </mesh>
      ))}
      {stage.things.map(
        ({ id, at, size, use }) =>
          size && (
            <mesh
              key={id}
              name={`stage-thing-${id}`}
              position={[...at]}
              visible={false}
              onClick={(event) => {
                event.stopPropagation()
                if (wasDrag(event)) return
                const again = use && director.it === id && !director.moving
                direct({ do: again ? 'use' : 'show', what: id })
              }}
              onPointerOver={(event) => {
                event.stopPropagation()
                setOver(id)
              }}
              onPointerOut={() => setOver((now) => (now === id ? undefined : now))}
            >
              <boxGeometry args={[...size]} />
            </mesh>
          )
      )}
    </group>
  )
}
