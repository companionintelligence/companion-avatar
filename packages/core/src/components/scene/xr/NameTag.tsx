import { useFrame } from '@react-three/fiber'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { useEffect, useMemo, useRef } from 'react'
import type { Group } from 'three'
import type { Thing } from '@ci-avatar/engine/walk'
import { StageState, director, sight, type StageStatus } from '../../../services/stage'
import { PanelPicture } from './panelPicture'
import { hangTag } from './tagPlace'

/** The plate for eyes a metre away, millimetres. It grows with distance, and reads the same from anywhere. */
const height = 34
const letters = 17

interface NameTagProps {
  thing: Pick<Thing, 'id' | 'label' | 'at' | 'size' | 'use'>
  /** How high the avatar's head is in the scene, metres. */
  headHeight: () => number
}

/** What a press on this thing would do, over the thing, for somebody who points at it in a headset. */
export function NameTag({ thing, headHeight }: NameTagProps) {
  const { id, label, use } = thing
  const [{ using }] = useSimpleStore(StageState) as [StageStatus, unknown]
  const ready = use && director.it === id && !director.moving
  const text = !ready ? label : using.includes(id) ? use.off : use.on
  const width = 24 + text.length * letters * 0.6
  const picture = useMemo(() => new PanelPicture({ width, height }), [width])
  useEffect(() => () => picture.dispose(), [picture])
  useEffect(() => {
    const box = { x: 8, y: 0, w: width - 16, h: height }
    picture.draw([], [{ text, box, size: letters, least: letters, lines: 1, middle: true }])
  }, [picture, text, width])

  const tag = useRef<Group>(null)
  useFrame(() => {
    const eyes = sight.visitor
    const head = { ...director.position, y: headHeight() }
    const { x, y, z, scale } = hangTag(thing, { width, height }, eyes, head)
    tag.current?.position.set(x, y, z)
    tag.current?.rotation.set(-Math.atan2(eyes.y - y, scale), Math.atan2(eyes.x - x, eyes.z - z), 0, 'YXZ')
    tag.current?.scale.setScalar(scale)
  })
  return (
    <group ref={tag} name="name-tag" pointerEvents="none">
      <mesh renderOrder={29}>
        <planeGeometry args={[width / 1000, height / 1000]} />
        <meshBasicMaterial
          map={picture.texture}
          transparent
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}
