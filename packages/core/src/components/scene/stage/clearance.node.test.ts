import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three'
import { expect, it } from 'vitest'
import { roomName } from '../environment/scenes'
import { clearance, headroom, overFloor, retreat } from './clearance'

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

it('lets a camera back away until there is a wall behind it', () => {
  const eyes = { x: 0, y: 1.6, z: -2 }
  const back = { x: 0, y: 0, z: -1 }
  expect(retreat(world(2.6), eyes, back, 5)).toBeCloseTo(0.65)
  expect(retreat(world(2.6), eyes, back, 0.5)).toBeCloseTo(0.5)
  expect(retreat(world(2.6), eyes, { ...back, z: 2 }, 5)).toBeCloseTo(5)
  // Upwards as well.
  expect(retreat(world(2.6), { ...eyes, z: 0 }, { x: 0, y: 1, z: 1 }, 5)).toBeCloseTo(Math.SQRT2 - 0.35)
  expect(retreat(world(2.6), { ...eyes, z: 0 }, { x: 0, y: 1, z: 0 }, 5)).toBeCloseTo(0.65)
  // In a doorway, a little way into the wall, it stays.
  expect(retreat(world(2.6), { ...eyes, z: -3.1 }, back, 5)).toBe(0)
})

it('keeps to the floor as far as its first edge', () => {
  // An L: a nook on the right, past a corner.
  const floor = [
    { x: -3, z: -3 },
    { x: 3, z: -3 },
    { x: 3, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: 3 },
    { x: -3, z: 3 }
  ]
  const from = { x: -1, z: 1 }
  expect(overFloor(floor, from, { x: -5, z: 0 }, 10)).toBeCloseTo(2, 2)
  expect(overFloor(floor, from, { x: 0, z: 1 }, 1.5)).toBe(1.5)
  // The way leads out of the floor and onto it again.
  expect(overFloor(floor, from, { x: 3, z: -1.2 }, 10)).toBeCloseTo(Math.hypot(1, 0.4), 2)
  expect(overFloor(floor, { x: 2, z: 2 }, { x: -1, z: 0 }, 10)).toBe(0)
  expect(overFloor(floor, from, { x: 0, z: 0 }, 10)).toBe(10)
})

it('lets an avatar grow until its hair is a beam’s depth below the ceiling, and no smaller than life', () => {
  const head = 1.6
  const low = headroom(world(2.6), middle, head)
  expect(low * head * 1.15).toBeCloseTo(2.4)
  expect(headroom(world(1.9), middle, head)).toBe(1)
  expect(headroom(new Group(), middle, head)).toBeGreaterThan(3)
})
