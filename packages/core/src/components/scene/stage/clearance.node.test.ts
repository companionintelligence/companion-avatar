import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three'
import { expect, it } from 'vitest'
import { roomName } from '../environment/scenes'
import { clearance, headroom } from './clearance'

/** A room with walls three metres from the middle, and a ceiling as high as is asked for. */
function world(ceiling: number) {
  const wall = (x: number, y: number, z: number, wide: number, high: number, deep: number) => {
    const mesh = new Mesh(new BoxGeometry(wide, high, deep), new MeshBasicMaterial())
    mesh.position.set(x, y, z)
    return mesh
  }
  const room = new Group().add(
    wall(0, 1.5, -3.05, 6, 3, 0.1),
    wall(3.05, 1.5, 0, 0.1, 3, 6),
    wall(0, ceiling + 0.05, 0, 6, 0.1, 6)
  )
  room.name = roomName
  const world = new Group().add(room)
  world.updateMatrixWorld()
  return world
}
const middle = { x: 0, y: 0, z: 0 }

it('finds how far one can go before a wall is in the way', () => {
  const eyes = { x: 0, y: 1.6, z: 1 }
  expect(clearance(world(2.6), eyes, { x: 0, y: 0, z: -1 }, 5)).toBeCloseTo(4)
  expect(clearance(world(2.6), eyes, { x: 1, y: 0, z: 0 }, 2)).toBe(2)
  expect(clearance(new Group(), eyes, { x: 1, y: 0, z: 0 }, 5)).toBe(5)
})

it('lets an avatar grow until its hair is a beam’s depth below the ceiling, and no smaller than life', () => {
  const head = 1.6
  const low = headroom(world(2.6), middle, head)
  expect(low * head * 1.15).toBeCloseTo(2.4)
  expect(headroom(world(1.9), middle, head)).toBe(1)
  expect(headroom(new Group(), middle, head)).toBeGreaterThan(3)
})
