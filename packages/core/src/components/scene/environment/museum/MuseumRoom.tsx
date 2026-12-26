import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import { Group } from 'three'
import { director } from '../../../../services/stage'
import { bays, museumScenes } from '../scenes/museum'
import { exhibitNames } from '../scenes/museumView'
import { contact, plaque, shell, table } from './architecture'
import { early } from './Early'
import { late } from './Late'
import { animate, assemble, disposeMuseum, group, type Part } from './kit'

const tables = ['altair', 'apple', 'c64', 'amiga', 'mac', 'next', 'pentium', 'imac', 'thinkpad']

function build(room: Group, era: number, narrow: boolean) {
  shell(room, era, narrow)
  museumScenes[era].stage.things.forEach(({ id }, i) => {
    const { x, z, yaw } = bays[i]
    const stand = group(room, x, 0, z)
    stand.name = 'exhibit-' + id
    stand.rotation.y = yaw
    const desktop = tables.includes(id)
    contact(stand, 0, 0.002, 0, 3.19, id === 'cray' ? 3.15 : 1.97)
    const mount = desktop ? table(stand, id, era) : stand
    const device = group(mount, id === 'apple' ? -0.32 : 0)
    if (era < 2) early(id, device)
    else late(id, device)
    plaque(stand, era, i, exhibitNames[id], !desktop)
  })
  return assemble(room)
}

export function MuseumRoom({ era }: { era: number }) {
  const narrow = useThree(({ size }) => size.width < size.height)
  const root = useRef<Group>(null)
  const pieces = useRef<Part[]>([])
  const still = useRef(false)
  useLayoutEffect(() => {
    const parent = root.current!
    const room = new Group()
    pieces.current = build(room, era, narrow)
    parent.add(room)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const read = () => {
      still.current = reduced.matches
    }
    read()
    reduced.addEventListener('change', read)
    return () => {
      reduced.removeEventListener('change', read)
      pieces.current = []
      parent.remove(room)
      disposeMuseum(room)
    }
  }, [era, narrow])
  useFrame(({ clock }, dt) => {
    animate(pieces.current, director.using, clock.elapsedTime, dt, still.current)
  })
  return (
    <group ref={root}>
      <hemisphereLight
        color={era === 1 ? '#ffe5b6' : '#fff9eb'}
        groundColor={era === 2 ? '#708bbe' : '#c7afa5'}
        intensity={0.62}
      />
      <directionalLight position={[-3, 4, 1]} color="#fef9f3" intensity={0.43} />
      <pointLight
        position={[0, 2.98, -2.72]}
        distance={5.4}
        decay={2}
        intensity={3.4}
        color={era === 1 ? '#ffc586' : '#ffdaba'}
      />
      <pointLight
        position={[2.68, 2.98, 0.2]}
        distance={4.8}
        decay={2}
        intensity={2.8}
        color={era === 2 ? '#64e8ff' : '#e1f4ff'}
      />
    </group>
  )
}
