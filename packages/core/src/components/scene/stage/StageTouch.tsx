import { useCursor } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { useMemo, useRef, useState } from 'react'
import { CylinderGeometry, ExtrudeGeometry, Shape, ShapeGeometry, type Group } from 'three'
import { distance, inside, seatDepth, type Action, type Point, type Stage } from '@ci-avatar/engine/walk'
import { StageState, aimAt, direct, director, type StageStatus } from '../../../services/stage'
import { RealRoomState, type RealRoomStatus } from '../../../services/stage/realRoom'
import { NameTag } from '../xr/NameTag'
import { pointTo } from '../xr/link'
import { greet } from './greet'
import { wasDrag } from './onlooker'

/** High enough that a tap on a table is a tap on the table, and low enough to see over. */
const furniture = 1.3
/** What a tap takes a seat for: a box from the floor to the top of a chair's back. */
const chair = [0.7, 1, 0.7] as const

/** A floor outline, drawn on its back so that it lies flat once turned over. */
const outline = (points: readonly Point[]) => {
  const shape = new Shape()
  points.forEach(({ x, z }, i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)))
  shape.closePath()
  return shape
}

const sitOn = (id: string): Action => ({ do: 'sit', on: id })

/** Everything in a scene that has a name and can be tapped, and what a tap on it asks for. */
const named = ({ things, seats }: Stage) => [
  ...things.flatMap(({ id, label, at, size, use }) => {
    const tap = (): Action => ({
      do: use && director.it === id && !director.moving ? 'use' : 'show',
      what: id
    })
    return size ? [{ id, label, at, size, use, tap }] : []
  }),
  ...seats.map(({ id, label, x, z }) => {
    const at = [x, chair[1] / 2, z] as const
    return { id, label, at, size: chair, use: undefined, tap: () => sitOn(id) }
  })
]

/** What stands on a scene's floor, and the seat it is, if it is one. */
const standing = ({ floor, seats }: Stage) => [
  ...floor.objects.map((object) => ({
    block: new ExtrudeGeometry(outline(object), { depth: furniture, bevelEnabled: false }).rotateX(
      -Math.PI / 2
    ),
    seat: seats.find((seat) => inside(seat, object))?.id
  })),
  ...floor.circles.map(({ radius, ...middle }) => ({
    block: new CylinderGeometry(radius, radius, furniture, 16).translate(middle.x, furniture / 2, middle.z),
    seat: seats.find((seat) => distance(seat, middle) < radius)?.id
  }))
]

interface StageTouchProps {
  stage: Stage
  inXR: boolean
  /** How high the avatar's head is in the scene, metres. */
  headHeight: () => number
}

/**
 * What can be tapped, clicked or pointed a headset's ray at: the floor to walk there, a seat to sit on, and each
 * thing to be shown it. A second tap on a thing the avatar is at starts it, or stops it. None of it is drawn.
 * Furniture takes its own taps, so a tap on a desk is not one on the floor behind it, and the avatar walks up to
 * the desk. The seat the avatar is on takes none. They are for the avatar.
 *
 * A headset has no cursor that changes over a thing, so there the thing's name appears.
 */
export function StageTouch({ stage, inXR, headHeight }: StageTouchProps) {
  const [{ seated }] = useSimpleStore(StageState) as [StageStatus, unknown]
  const group = useRef<Group>(null)
  const [over, setOver] = useState<string>()
  useCursor(over !== undefined)

  const floor = useMemo(
    () => new ShapeGeometry(stage.floor.bounds.map(outline)).rotateX(-Math.PI / 2),
    [stage]
  )
  const blocks = useMemo(() => standing(stage), [stage])
  const targets = useMemo(() => named(stage), [stage])
  const taken = seated ? director.seat?.id : undefined

  const spot = ({ point }: ThreeEvent<MouseEvent>): Point => {
    const { x, z } = group.current?.worldToLocal(point.clone()) ?? point
    return { x, z }
  }
  const press = (order: (event: ThreeEvent<MouseEvent>) => Action) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (!wasDrag(event)) direct(order(event))
  }
  const walk = press((event) => {
    aimAt(spot(event))
    return { do: 'there' }
  })
  const under = (id: string) => ({
    onPointerOver: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation()
      setOver(id)
    },
    onPointerOut: () => setOver((now) => (now === id ? undefined : now))
  })
  const point = inXR ? (event: ThreeEvent<PointerEvent>) => pointTo(spot(event)) : undefined
  const tagged = inXR && targets.find(({ id }) => id === over)

  return (
    <group ref={group} pointerEventsType={{ allow: 'ray' }}>
      {tagged && <NameTag thing={tagged} headHeight={headHeight} />}
      <mesh name="stage-floor" geometry={floor} visible={false} onClick={walk} onPointerMove={point} />
      {blocks.map(({ block, seat }, i) =>
        seat ? (
          seat !== taken && (
            <mesh
              key={i}
              geometry={block}
              visible={false}
              onClick={press(() => sitOn(seat))}
              {...under(seat)}
            />
          )
        ) : (
          <mesh key={i} geometry={block} visible={false} onClick={walk} />
        )
      )}
      {targets.map(
        ({ id, at, size, tap }) =>
          id !== taken && (
            <mesh
              key={id}
              name={`stage-thing-${id}`}
              position={[...at]}
              visible={false}
              onClick={press(tap)}
              onPointerMove={inXR ? () => pointTo({ x: at[0], z: at[2] }) : undefined}
              {...under(id)}
            >
              <boxGeometry args={[...size]} />
            </mesh>
          )
      )}
    </group>
  )
}

/**
 * The avatar, for a tap or a headset's ray. It greets the visitor, and is out of the way while it is being
 * placed. One that `floats` does not bend for a seat.
 */
export function AvatarTouch({ floats }: { floats: boolean }) {
  const [{ ready, seated }] = useSimpleStore(StageState) as [StageStatus, unknown]
  const [{ state }] = useSimpleStore(RealRoomState) as [RealRoomStatus, unknown]
  const [over, setOver] = useState(false)
  useCursor(over)
  const bent = seated && !floats
  return (
    <group
      name="avatar-touch"
      visible={false}
      pointerEvents={ready && state !== 'placing' ? 'auto' : 'none'}
      pointerEventsType={{ allow: 'ray' }}
      onClick={(event) => {
        event.stopPropagation()
        if (!wasDrag(event)) greet()
      }}
      onPointerOver={(event) => {
        event.stopPropagation()
        setOver(true)
      }}
      onPointerOut={() => setOver(false)}
    >
      {bent ? (
        <>
          <mesh position={[0, 0.88, -seatDepth]}>
            <cylinderGeometry args={[0.24, 0.24, 0.92, 12]} />
          </mesh>
          <mesh position={[0, 0.28, -seatDepth / 2]}>
            <boxGeometry args={[0.42, 0.56, seatDepth + 0.3]} />
          </mesh>
        </>
      ) : (
        <mesh position-y={0.88}>
          <cylinderGeometry args={[0.24, 0.24, 1.7, 12]} />
        </mesh>
      )}
    </group>
  )
}
