import type { Group } from 'three'
import { bays, museumScenes } from '../scenes/museum'
import { exhibitNames } from '../scenes/museumView'
import { contact, plaque, shell, table } from './architecture'
import { early } from './Early'
import { late } from './Late'
import { assemble, group } from './kit'

const tables = ['altair', 'apple', 'c64', 'amiga', 'mac', 'next', 'pentium', 'imac', 'thinkpad']

export function build(room: Group, era: number, narrow: boolean) {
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
