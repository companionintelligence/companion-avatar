import { useCursor } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { useMemo, useRef, useState } from 'react'
import { ExtrudeGeometry, Shape, ShapeGeometry, type Group } from 'three'
import type { Point, Stage } from '@ci-avatar/engine/walk'
import { StageState, aimAt, direct, director, type StageStatus } from '../../../services/stage'
import { RealRoomState, type RealRoomStatus } from '../../../services/stage/realRoom'
import { NameTag } from '../xr/NameTag'
import { pointTo } from '../xr/link'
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

interface StageTouchProps {
  stage: Stage
  inXR: boolean
  /** How high the avatar's head is in the scene, metres. */
  headHeight: () => number
}

/**
 * What can be tapped, clicked or pointed a headset's ray at: the floor to walk there, and each thing to be
 * shown it. A second tap on a thing the avatar is at starts it, or stops it. None of it is drawn. Furniture
 * takes its own taps, so a tap on a desk is not one on the floor behind it, and the avatar walks up to the
 * desk.
 *
 * A headset has no cursor that changes over a thing, so there the thing's name appears.
 */
export function StageTouch({ stage, inXR, headHeight }: StageTouchProps) {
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

  const spot = ({ point }: ThreeEvent<MouseEvent>): Point => {
    const { x, z } = group.current?.worldToLocal(point.clone()) ?? point
    return { x, z }
  }
  const walk = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (wasDrag(event)) return
    aimAt(spot(event))
    direct({ do: 'there' })
  }
  const point = inXR ? (event: ThreeEvent<PointerEvent>) => pointTo(spot(event)) : undefined
  const named = inXR && stage.things.find(({ id }) => id === over)

  return (
    <group ref={group} pointerEventsType={{ allow: 'ray' }}>
      {named && <NameTag thing={named} headHeight={headHeight} />}
      <mesh name="stage-floor" geometry={floor} visible={false} onClick={walk} onPointerMove={point} />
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
              onPointerMove={inXR ? () => pointTo({ x: at[0], z: at[2] }) : undefined}
              onPointerOut={() => setOver((now) => (now === id ? undefined : now))}
            >
              <boxGeometry args={[...size]} />
            </mesh>
          )
      )}
    </group>
  )
}

/** The avatar, for a tap or a headset's ray. It waves back, and is out of the way while it is being placed. */
export function AvatarTouch() {
  const [{ ready }] = useSimpleStore(StageState) as [StageStatus, unknown]
  const [{ state }] = useSimpleStore(RealRoomState) as [RealRoomStatus, unknown]
  const [over, setOver] = useState(false)
  useCursor(over)
  return (
    <mesh
      name="avatar-touch"
      position-y={0.88}
      visible={false}
      pointerEvents={ready && state !== 'placing' ? 'auto' : 'none'}
      pointerEventsType={{ allow: 'ray' }}
      onClick={(event) => {
        event.stopPropagation()
        if (!wasDrag(event)) direct({ do: 'perform', move: 'wave' })
      }}
      onPointerOver={(event) => {
        event.stopPropagation()
        setOver(true)
      }}
      onPointerOut={() => setOver(false)}
    >
      <cylinderGeometry args={[0.24, 0.24, 1.7, 12]} />
    </mesh>
  )
}
