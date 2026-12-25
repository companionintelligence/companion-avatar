import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  GESTURES,
  measureClips,
  readRig,
  type BodyClips,
  type Cut,
  type MotionRig,
  type Take
} from '@ci-avatar/engine'
import { Director } from '@ci-avatar/engine/walk'
import { Group, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { MANNERS, PERSONALITY_OPTIONS, mannerOf } from '../../../services/animation/config/personalityConfig'
import { sight } from '../../../services/stage'
import { avatarName } from '../environment/scenes'
import { AvatarBody, type Moment } from './avatarBody'
import { isFeminineAvatar } from './AvatarOptions'
import { takeFor } from './motionLibrary'

vi.mock('./motionLibrary', async (original) => ({
  ...(await original<typeof import('./motionLibrary')>()),
  takeFor: vi.fn()
}))

// Some of these live through minutes, thirty frames to the second.
vi.setConfig({ testTimeout: 20_000 })

// The skeleton and the walking clips of the women's Rocketbox set, as a body without a skin.
let scene: Object3D
let rig: MotionRig
let clips: BodyClips
beforeAll(async () => {
  const file = '../../../../../../assets/animations/rocketbox/rocketbox-anims-female.glb'
  const bytes = readFileSync(fileURLToPath(new URL(file, import.meta.url)))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
  scene = gltf.scene
  rig = readRig(scene)!
  clips = measureClips(gltf.animations, scene)!
})

const FRAME = 1 / 30
const quiet: Moment = {
  occasion: 'idle',
  left: 0,
  sad: false,
  manner: MANNERS.friendly,
  busyHands: false,
  still: false,
  turns: {}
}

let body: AvatarBody
let stage: Director
beforeEach(() => {
  // The same chances every time, so a test that passes once always does.
  let seed = 7
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647)
  stage = new Director()
  body = new AvatarBody(scene, rig, true, stage)
  body.learn(clips)
  // Two seconds with nothing in them: what counts here is which gesture it is, and how long it lasts.
  vi.mocked(takeFor)
    .mockReset()
    .mockImplementation(async () => ({ name: '', duration: 2, rig, turns: {} }))
})
afterEach(() => {
  body.restore()
  sight.gesturing = false
  sight.palm = undefined
  vi.restoreAllMocks()
})

/** Live through so many seconds, and see each frame. */
const live = (seconds: number, moment: Partial<Moment> = {}, look?: () => void) => {
  for (let time = 0; time < seconds; time += FRAME) {
    body.restore()
    const left = moment.left === undefined ? 0 : Math.max(0, moment.left - time)
    body.update(FRAME, { ...quiet, ...moment, left })
    look?.()
  }
}

/** How far the hands go, metres, over so many seconds. */
const handling = (seconds: number, moment: Partial<Moment>) => {
  let went = 0
  let last: Vector3[] | undefined
  live(seconds, moment, () => {
    scene.updateMatrixWorld(true)
    const now = [rig.nodes.leftHand!, rig.nodes.rightHand!].map((hand) =>
      hand.getWorldPosition(new Vector3())
    )
    now.forEach((hand, i) => (went += last ? hand.distanceTo(last[i]) : 0))
    last = now
  })
  return went
}

describe('a gesture that is asked for', () => {
  it('keeps the hands busy for as long as it takes', async () => {
    const seconds = await body.make(GESTURES.bow)
    expect(seconds).toBeCloseTo(2 / GESTURES.bow[0].speed!)
    live(0.5)
    expect(sight.gesturing).toBe(true)
    live(seconds! + 0.5)
    expect(sight.gesturing).toBe(false)
  })

  it('is a different dance every time', async () => {
    const danced: Cut[] = []
    vi.mocked(takeFor).mockImplementation(async (cut) => {
      danced.push(cut)
      return { name: '', duration: 2, rig, turns: {} }
    })
    for (let i = 0; i < 30; i++) await body.make(GESTURES.dance)
    expect(danced.some((cut, i) => cut === danced[i - 1])).toBe(false)
    expect(new Set(danced).size).toBe(GESTURES.dance.length)
  })

  it('gives way to the next one, whichever file arrives first', async () => {
    const arrive: ((take: Take) => void)[] = []
    vi.mocked(takeFor).mockImplementation(() => new Promise((resolve) => arrive.push(resolve)))
    const [first, second] = [body.make(GESTURES.wave), body.make(GESTURES.clap)]
    const take = { name: '', duration: 2, rig, turns: {} }
    arrive[1](take)
    arrive[0](take)
    expect(await second).toBeGreaterThan(0)
    expect(await first).toBeUndefined()
  })

  it('is dropped when its clip takes so long that nobody is waiting for it any more', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    vi.mocked(takeFor).mockImplementation(async () => {
      clock.mockReturnValue(6000)
      return { name: '', duration: 2, rig, turns: {} }
    })
    const made = await body.make(GESTURES.wave)
    clock.mockRestore()
    expect(made).toBeUndefined()
    live(0.2)
    expect(sight.gesturing).toBe(false)
  })

  it('ends when the avatar is told to stop', async () => {
    await body.make(GESTURES.dance)
    live(0.5)
    body.rest()
    live(0.1)
    expect(sight.gesturing).toBe(false)
  })
})

describe('a hand held out', () => {
  it('says where its palm is for as long as the visitor may take it', () => {
    stage.palm = { way: 'five', hand: 'right' }
    live(1)
    const palm = sight.palm!
    scene.updateMatrixWorld(true)
    expect(rig.nodes.rightHand!.getWorldPosition(new Vector3()).distanceTo(palm as Vector3)).toBeLessThan(
      0.12
    )
    stage.palm = undefined
    live(0.1)
    expect(sight.palm).toBeUndefined()
  })

  it('is not held out when it is only put up', () => {
    stage.palm = { way: 'up', hand: 'both' }
    live(1)
    expect(sight.palm).toBeUndefined()
  })
})

describe('standing about', () => {
  it('finds something to do now and then, which keeps nobody waiting', () => {
    live(180)
    expect(vi.mocked(takeFor).mock.calls.length).toBeGreaterThan(1)
    expect(sight.gesturing).toBe(false)
  })

  it('does nothing for somebody who asked for less movement', () => {
    expect(handling(120, { still: true, manner: MANNERS.energetic })).toBeLessThan(0.01)
    expect(takeFor).not.toHaveBeenCalled()
  })

  it('listens while the visitor types, and nods', () => {
    const nods = (type: boolean) => {
      let dips = 0
      for (let i = 0; i < 30; i++) {
        if (type) body.heed()
        live(1, {}, () => (dips += body.head.x > 0.02 ? 1 : 0))
      }
      return dips
    }
    expect(nods(false)).toBe(0)
    expect(nods(true)).toBeGreaterThan(0)
  })

  it('nods and shakes its head when it is asked to', () => {
    const most = { x: 0, y: 0 }
    const watch = () => {
      most.x = Math.max(most.x, body.head.x)
      most.y = Math.max(most.y, Math.abs(body.head.y))
    }
    body.nod('nod')
    live(1.6, {}, watch)
    expect(most.x).toBeGreaterThan(0.12)
    expect(most.y).toBeLessThan(0.01)
    body.nod('shake')
    live(1.6, {}, watch)
    expect(most.y).toBeGreaterThan(0.2)
    expect(sight.gesturing).toBe(false)
  })
})

describe('looking', () => {
  const lamp: [number, number, number] = [1.2, 0.8, 1.9]
  let world: Group
  beforeEach(() => {
    // The scene, moved and turned as a whole, with the avatar in it.
    world = new Group()
    world.position.set(-4, 0.5, 7)
    world.rotation.y = 1.1
    const spot = new Group()
    spot.name = avatarName
    world.add(spot.add(scene))
    Object.assign(sight.visitor, { x: -0.5, y: 1.6, z: 2 })
  })
  afterEach(() => {
    scene.removeFromParent()
    sight.size = 1
  })
  const inScene = () => world.worldToLocal(body.seen().clone()).toArray()
  const close = (place: number[], to: number[], digits = 2) =>
    place.forEach((at, i) => expect(at).toBeCloseTo(to[i], digits))

  it('has its eyes on the visitor, and soon on a thing it is to look at', () => {
    Object.assign(stage.position, { x: 0.3, z: -0.4 })
    body.look(FRAME)
    close(inScene(), [-0.5, 1.6, 2])

    stage.gaze = lamp
    body.look(FRAME)
    // On their way there, and no jump.
    expect(inScene()[0]).toBeGreaterThan(-0.4)
    expect(inScene()[0]).toBeLessThan(1.1)
    for (let i = 0; i < 9; i++) body.look(FRAME)
    close(inScene(), lamp)
  })

  it('keeps them there while the body turns under them and changes size', () => {
    stage.gaze = lamp
    for (let i = 0; i < 20; i++) body.look(FRAME)
    for (let i = 0; i < 10; i++) {
      stage.walker.yaw += 0.1
      sight.size += 0.005
      body.look(FRAME)
      close(inScene(), lamp, 1)
    }
  })

  it('does not cross its eyes over what is right in front of its nose', () => {
    stage.gaze = [stage.position.x, 1.5, stage.position.z + 0.1]
    for (let i = 0; i < 20; i++) body.look(FRAME)
    const [x, , z] = inScene()
    expect(Math.hypot(x - stage.position.x, z - stage.position.z)).toBeCloseTo(0.5, 2)
  })
})

describe('talking', () => {
  it('moves the hands with the line, and lets them hang after it', () => {
    const talking = handling(8, { occasion: 'speaking', left: 8 })
    live(1.5)
    const after = handling(8, {})
    expect(talking).toBeGreaterThan(0.8)
    expect(after).toBeLessThan(talking / 4)
  })

  it('has quieter hands for a sad line', () => {
    const mean = (sad: boolean) => {
      let sum = 0
      for (let i = 0; i < 4; i++) {
        sum += handling(12, { occasion: 'speaking', left: 12, sad })
        live(2)
      }
      return sum
    }
    expect(mean(true)).toBeLessThan(mean(false) * 0.75)
  })
})

describe('the six personalities', () => {
  it('each have a way of their own to carry themselves', () => {
    const manners = PERSONALITY_OPTIONS.map(({ id }) => mannerOf(id))
    expect(new Set(manners).size).toBe(PERSONALITY_OPTIONS.length)
    for (const { pace, size, often, restless, head } of manners) {
      expect(pace).toBeGreaterThan(0.7)
      expect(pace).toBeLessThan(1.3)
      for (const share of [size, often, restless]) {
        expect(share).toBeGreaterThan(0)
        expect(share).toBeLessThanOrEqual(1)
      }
      expect(head).toBeGreaterThan(0.5)
      expect(head).toBeLessThan(1.6)
    }
    expect(mannerOf('nobody we know')).toBe(MANNERS.friendly)
  })

  it('walk at their own pace, until the visitor asks for another', () => {
    live(0.1, { manner: MANNERS.energetic })
    const quick = stage.walker.pace
    stage.order({ do: 'pace', pace: 'slower' })
    const asked = stage.walker.pace
    live(0.1, { manner: MANNERS.energetic })
    expect(stage.walker.pace).toBe(asked)
    live(0.1, { manner: MANNERS.calm })
    expect(stage.walker.pace).toBeLessThan(quick * 0.75)
  })

  it('have their heads go with their words more or less', () => {
    const way = (manner: Moment['manner']) => {
      let went = 0
      let last = 0
      live(60, { occasion: 'speaking', left: 60, manner }, () => {
        went += Math.abs(body.head.y - last)
        last = body.head.y
      })
      return went
    }
    expect(way(MANNERS.playful)).toBeGreaterThan(way(MANNERS.calm) * 1.6)
  })

  it('talk with their hands more or less', () => {
    const mean = (manner: Moment['manner']) => {
      let sum = 0
      for (let i = 0; i < 4; i++) {
        sum += handling(12, { occasion: 'speaking', left: 12, manner })
        live(2, { manner })
      }
      return sum
    }
    expect(mean(MANNERS.energetic)).toBeGreaterThan(mean(MANNERS.calm) * 1.4)
  })
})

describe('isFeminineAvatar', () => {
  it.each([
    ['/assets/avatars/rocketbox/Female_Adult_01.hd.glb', true],
    ['/assets/avatars/25-1-3_CI_model_female_Ash.hd.glb', true],
    ['/assets/avatars/humgen-aria-03.vrm', true],
    ['/assets/avatars/rpm-mixamo-t-posed.hd.glb', true],
    ['/assets/avatars/rocketbox/Male_Adult_05.hd.glb', false],
    ['/assets/avatars/25-1-3_CI_model_male_Greg.hd.glb', false],
    // Reads as either, and moves as in the men's set.
    ['/assets/avatars/25-1-3_CI_model_female_glasses_short_hair.hd.glb', false],
    ['/assets/avatars/vrm/kenji.vrm', false],
    ['/assets/avatars/ci-companion-teal-01.glb', false]
  ])('%s: %s', (source, feminine) => expect(isFeminineAvatar(source)).toBe(feminine))
})
