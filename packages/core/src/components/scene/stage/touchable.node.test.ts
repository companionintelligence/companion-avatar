import { Box3, DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { Stage } from '@ci-avatar/engine/walk'
import { SCENES } from '../environment/scenes'
import { seenOver, standing } from './touchable'

const boxes = ({ things }: Stage) =>
  things.flatMap(({ at, size }) =>
    size ? [new Box3().setFromCenterAndSize(new Vector3(...at), new Vector3(...size))] : []
  )

/** The furniture of a scene the way it is set up for a pointer, in a group that need not be in the middle of the world. */
function furnished(stage: Stage, at = new Vector3()) {
  const group = new Group()
  group.position.copy(at)
  for (const { block } of standing(stage)) {
    const mesh = new Mesh(block, new MeshBasicMaterial({ side: DoubleSide }))
    mesh.raycast = seenOver(boxes(stage))
    group.add(mesh)
  }
  group.updateMatrixWorld()
  return group
}

/** Whether furniture is in the way from the eyes to a point. */
const stopped = (group: Group, eyes: Vector3, to: Vector3) => {
  const way = to.clone().sub(eyes)
  const far = way.length()
  return new Raycaster(eyes, way.normalize(), 0, far).intersectObject(group).length > 0
}
const lab = SCENES.find(({ id }) => id === 'datacenter-1970s')!.stage
const place = (stage: Stage, id: string) => new Vector3(...stage.things.find((thing) => thing.id === id)!.at)

describe('a tap past a desk', () => {
  const eyes = new Vector3(0, 1.45, 2.4)

  it.each(['ramac', 'tape', 'disk', 'plugboard', 'cp500'])('is for the %s that is seen over it', (id) => {
    expect(stopped(furnished(lab), eyes, place(lab, id))).toBe(false)
    // From a hand in a headset, which is lower than the eyes, and wherever the scene is in the world.
    const at = new Vector3(3, 0.5, -2)
    const hand = new Vector3(0.2, 1.1, 1.8).add(at)
    expect(stopped(furnished(lab, at), hand, place(lab, id).add(at))).toBe(false)
  })

  it('is for the desk when it is lower than its top, or meets nothing with a name', () => {
    const group = furnished(lab)
    // Its front, and on through it to the floor.
    const past = new Vector3(0.9, 0.5, -1.41).sub(eyes).multiplyScalar(3).add(eyes)
    expect(stopped(group, eyes, past)).toBe(true)
    // Over the desk and onto the floor behind it.
    const bare = furnished({ ...lab, things: [] })
    expect(stopped(bare, eyes, place(lab, 'ramac'))).toBe(true)
  })

  it('is stopped by nothing that the eyes are inside', () => {
    expect(stopped(furnished(lab), new Vector3(0, 1, -1.7), new Vector3(0, 1, 2))).toBe(false)
  })
})

it('no tap on June’s reels is one on the console before them', () => {
  const { stage } = SCENES.find(({ id }) => id === 'retrofutura')!
  const screen = stage.things.find(({ id }) => id === 'screen')!
  const box = new Box3().setFromCenterAndSize(new Vector3(...screen.at), new Vector3(...screen.size!))
  const eyes = new Vector3(0, 1.52, 2.21)
  // The middle of each reel above the console, as measured in the room.
  for (const reel of [
    new Vector3(-2.88, 1.4, -2.47),
    new Vector3(-2.51, 1.38, -2.61),
    new Vector3(-1.8, 1.38, -3.04)
  ]) {
    const ray = new Raycaster(eyes, reel.clone().sub(eyes).normalize()).ray
    expect(ray.intersectsBox(box)).toBe(false)
  }
})
