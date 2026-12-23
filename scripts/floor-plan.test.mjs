import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { expect, test } from 'vitest'
import { groups, hull, loadRoom, occupied, simplify } from './floor-plan.mjs'

const require = createRequire(new URL('../packages/core/package.json', import.meta.url))
const THREE = await import(pathToFileURL(require.resolve('three')).href)

const box = (width, height, depth, x, y, z) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth))
  mesh.position.set(x, y + height / 2, z)
  return mesh
}
const plan = async (...meshes) => {
  const room = new THREE.Group()
  room.add(...meshes)
  return groups(await occupied(room)).map((group) => simplify(hull(group)))
}
const reach = (outline) => {
  const [xs, zs] = [outline.map(([x]) => x), outline.map(([, z]) => z)]
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
}

test('a table is an obstacle of its own size, in the right place', async () => {
  const [outline, ...more] = await plan(box(1.2, 0.75, 0.6, -1.5, 0, 0.8))
  assert.equal(more.length, 0)
  const [left, right, back, front] = reach(outline)
  expect(left).toBeCloseTo(-2.1, 1)
  expect(right).toBeCloseTo(-0.9, 1)
  expect(back).toBeCloseTo(0.5, 1)
  expect(front).toBeCloseTo(1.1, 1)
})

test('a rug, and a lamp above everybody’s head, are not in the way', async () => {
  expect(await plan(box(2, 0.02, 2, 0, 0, 0), box(0.4, 0.3, 0.4, 0, 2.2, 0))).toEqual([])
})

test('two things nobody fits between are one obstacle, and two with a passage are two', async () => {
  const near = await plan(box(0.5, 1, 0.5, 0, 0, 0), box(0.5, 1, 0.5, 0.7, 0, 0))
  const far = await plan(box(0.5, 1, 0.5, 0, 0, 0), box(0.5, 1, 0.5, 1.6, 0, 0))
  expect(near).toHaveLength(1)
  expect(far).toHaveLength(2)
})

test('a round table comes out with a handful of corners', () => {
  const circle = Array.from({ length: 64 }, (_, i) => {
    const turn = (i / 64) * 2 * Math.PI
    return [Math.cos(turn), Math.sin(turn)]
  })
  const outline = simplify(hull(circle))
  expect(outline.length).toBeLessThanOrEqual(8)
  expect(Math.max(...outline.map(([x]) => x))).toBeGreaterThan(0.85)
})

test('Bay 07 still has the desks its scene walks around', async () => {
  globalThis.self ??= globalThis
  const room = await loadRoom('assets/environments/bay07-02.glb', -0.185)
  const cells = await occupied(room)
  // The avatar's own place and the visitor's are open floor.
  for (const [x, z] of [
    [0, 0],
    [0, 1.8]
  ])
    expect(cells.has(`${Math.round(x / 0.05)},${Math.round(z / 0.05)}`)).toBe(false)
  expect(groups(cells).length).toBeGreaterThan(1)
}, 30_000)
