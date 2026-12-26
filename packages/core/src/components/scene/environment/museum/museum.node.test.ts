import { expect, it } from 'vitest'
import { Box3, Group, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { bays, museumScenes } from '../scenes/museum'
import { detailView, exhibitNames } from '../scenes/museumView'
import { table } from './architecture'
import { early } from './Early'
import { late } from './Late'
import { animate, assemble, disposeMuseum, group } from './kit'

function meshes(root: Group) {
  const found: Mesh[] = []
  root.traverse((node) => {
    if (node instanceof Mesh) found.push(node)
  })
  return found
}

const corners = (models: Mesh[]) =>
  models.reduce((total, { geometry }) => total + (geometry.index ?? geometry.attributes.position).count, 0)

const cabinets = new Set(['cpu', 'tape', 'reader', 'printer', 'cray', 'vax', 'microvax'])
const rooms = museumScenes.map((scene, era) => ({ scene, era, build: era < 2 ? early : late }))

it.each(rooms)('$scene.id builds every exhibit in view and batches without dropping triangles', ({ scene, era, build }) => {
  const room = new Group()
  scene.stage.things.forEach(({ id }, index) => {
    expect(exhibitNames[id], id).toBeTruthy()
    const { x, z, yaw } = bays[index]
    const base = group(room, x, 0, z)
    base.rotation.y = yaw
    const stand = cabinets.has(id) ? base : table(base, id, era)
    const model = group(stand, id === 'apple' ? -0.32 : 0)
    build(id, model)
    model.updateWorldMatrix(true, true)
    // Measure the actual machine before static geometry moves into room-wide batches.
    const bounds = new Box3().setFromObject(model, true)
    expect(bounds.isEmpty(), id).toBe(false)
    for (const aspect of [16 / 9, 9 / 16]) {
      const camera = new PerspectiveCamera(50, aspect, 0.03, 50)
      const view = detailView(scene, id, aspect, camera.fov)!
      camera.position.set(...view.eye)
      camera.lookAt(...view.target)
      camera.updateMatrixWorld()
      expect(camera.getWorldDirection(new Vector3()).dot(base.getWorldDirection(new Vector3())), id).toBeLessThan(0)
      const center = bounds.getCenter(new Vector3()).project(camera)
      expect(Math.max(Math.abs(center.x), Math.abs(center.y), Math.abs(center.z)), id).toBeLessThan(1)
    }
  })
  // Both the original pieces and merged resources must be released by the end of a visit.
  const live = new Set<object>()
  function track({ geometry, material }: Mesh) {
    for (const resource of [geometry, ...[material].flat()]) {
      if (live.has(resource)) continue
      live.add(resource)
      resource.addEventListener('dispose', () => live.delete(resource))
    }
  }
  const before = meshes(room)
  before.forEach(track)
  const total = corners(before)
  assemble(room)
  const after = meshes(room)
  after.forEach(track)
  expect(after.length).toBeLessThan(before.length)
  expect(corners(after)).toBe(total)
  disposeMuseum(room)
  expect(live.size).toBe(0)
})

it.each(rooms)('$scene.id preserves working controls and respects reduced motion', ({ scene, build }) => {
  const { id } = scene.stage.things.find((thing) => thing.use)!
  const room = new Group()
  build(id, room)
  const parts = assemble(room)
  const expected = id === 'altair' ? ['blink'] : id === 'imac' ? [] : ['spin']
  expect(new Set(parts.map(({ kind }) => kind))).toEqual(new Set(['on', 'off', ...expected]))
  for (const part of parts) {
    expect(part.id).toBe(id)
    expect(room.getObjectById(part.node.id)).toBe(part.node)
    expect(meshes(part.node).length).toBeGreaterThan(0)
  }
  const angles = () => parts.filter(({ kind }) => kind === 'spin').map(({ node }) => node.rotation.z)
  const visible = () => parts.filter(({ node, kind }) => kind !== 'spin' && node.visible).map(({ kind }) => kind).sort()
  const initial = angles()
  animate(parts, [], 0, 1 / 60, false)
  expect(visible()).toEqual(['off'])
  expect(angles()).toEqual(initial)
  const phases = new Set<string>()
  for (let frame = 0; frame < 120; frame++) {
    animate(parts, [id], frame / 60, 1 / 60, false)
    phases.add(visible().join(' '))
  }
  expect(phases).toEqual(new Set(id === 'altair' ? ['on', 'blink on'] : ['on']))
  const running = angles()
  running.forEach((angle, i) => expect(angle).not.toBe(initial[i]))
  animate(parts, [id], 1, 1 / 60, true)
  expect(angles()).toEqual(running)
  expect(visible()).toEqual(id === 'altair' ? ['blink', 'on'] : ['on'])
  animate(parts, [], 2, 1 / 60, false)
  expect(visible()).toEqual(['off'])
  expect(angles()).toEqual(running)
  disposeMuseum(room)
})
