/** Whether the plans in the scenes' data agree with the rooms that are shipped. */
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { SCENES } from '../../packages/core/src/components/scene/environment/scenes/index.ts'
import { BodyMotion, measureClips } from '../../packages/engine/src/motion/body.ts'
import { Shape } from '../../packages/engine/src/motion/shape.ts'
import { loadBody, loadClips } from '../../packages/engine/src/motion/testing.ts'
import { Director } from '../../packages/engine/src/walk/index.ts'
import { free } from '../../packages/engine/src/walk/navigation.ts'
import { loadRoom, occupied } from '../floor-plan.mjs'

globalThis.self ??= globalThis
const require = createRequire(new URL('../../packages/core/package.json', import.meta.url))
const { Raycaster, Vector3 } = await import(pathToFileURL(require.resolve('three')).href)

const dt = 1 / 60
const rooms = SCENES.filter(({ baked }) => baked)
const ordersFor = ({ id, use }) => [
  [`shows the ${id}`, { do: 'show', what: id }],
  ...(use ? [[`uses the ${id}`, { do: 'use', what: id, on: true }]] : [])
]

describe.each(rooms.map((scene) => [scene.label, scene]))('%s', (_, { baked, host, stage }) => {
  let model, root, rig, body
  beforeAll(async () => {
    const kind = host.includes('/Female') ? 'female' : 'male'
    const clips = await loadClips(`animations/rocketbox/rocketbox-anims-${kind}.glb`)
    model = await loadRoom(baked.model.slice(1))
    ;({ root, rig } = await loadBody(host.replace('/assets/', '')))
    body = () => new BodyMotion(rig, measureClips(clips.animations, clips.scene), new Shape(rig, root))
  }, 60_000)

  it('has nothing standing where the avatar can walk', async () => {
    const around = Array.from({ length: 8 }, (_, i) => (i / 4) * Math.PI)
    const inTheWay = [...(await occupied(model))]
      .map((cell) => cell.split(',').map((n) => Number(n) * 0.05))
      .filter(([x, z]) =>
        around.some((way) => free({ x: x + 0.17 * Math.sin(way), z: z + 0.17 * Math.cos(way) }, stage.floor))
      )
    expect(inTheWay).toEqual([])
  }, 60_000)

  it.each(stage.things.flatMap(ordersFor))(
    'has a host whose arm goes through nothing when the host %s',
    (_, order) => {
      const director = new Director(stage)
      director.order(order)
      const reaching = () => director.point ?? director.touch
      const frame = { viewer: { x: 0, z: 2.4 }, look: Math.PI }
      for (let i = 0; i < 30 / dt && !reaching(); i++) director.tick(dt, frame)
      const goal = reaching()
      expect(goal).toBeDefined()

      const { position, yaw } = director
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
      const [x, z] = [goal[0] - position.x, goal[2] - position.z]
      const own = new Vector3(x * cos - z * sin, goal[1], x * sin + z * cos)
      const motion = body()
      for (let i = 0; i < 1 / dt; i++) {
        motion.restore()
        motion.update(dt, {
          ...{
            speed: 0,
            travelled: 0,
            turned: 0,
            posture: 'stand',
            progress: 0,
            seat: 0.48,
            size: 1,
            gesture: 0
          },
          [director.point ? 'point' : 'touch']: own
        })
      }
      root.updateMatrixWorld(true)
      const cut = ['left', 'right'].flatMap((side) => {
        const joints = ['Arm', 'ForeArm', 'Hand', 'Middle1'].map((joint) => {
          const at = rig.nodes[side + joint].getWorldPosition(new Vector3())
          return new Vector3(at.x * cos + at.z * sin + position.x, at.y, at.z * cos - at.x * sin + position.z)
        })
        return joints.slice(1).filter((to, i) => {
          const way = to.clone().sub(joints[i])
          const ray = new Raycaster(joints[i], way.clone().normalize(), 0, way.length())
          return ray.intersectObject(model, true).length > 0
        })
      })
      motion.restore()
      expect(cut).toEqual([])
    },
    30_000
  )
})
