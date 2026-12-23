import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { BodyMotion, measureClips, type BodyStep } from './body'
import { Figure, armOf, emptyPose, handOf, legOf, placeOf, sides, type Limb } from './figure'
import { GESTURES, Gestures, WAITING, another, spanOf, takeCut, type Cut } from './gestures'
import { isLeg, sourceRig, type Joint } from './joints'
import { readTake, takeOf, type Take } from './retarget'
import { Shape } from './shape'
import { loadBody, loadClips } from './testing'

// One avatar of every kind of skeleton in the app, and three of unusual build, because a clip that is made over well
// for one can be broken on the next.
const AVATARS = {
  Rocketbox: 'avatars/rocketbox/Female_Adult_01.mid.glb',
  Mixamo: 'avatars/25-1-3_CI_model_male_Greg.glb',
  'Ready Player Me': 'avatars/rpm-mixamo-t-posed.glb',
  'VRM 0': 'avatars/vrm/kenji.vrm',
  'VRM 1': 'avatars/humgen-aria-02.vrm',
  Companion: 'avatars/ci-companion-teal-01.glb',
  'short shins and broad hips': 'avatars/vrm/maya.vrm',
  'long palms': 'avatars/vrm/scout.vrm',
  'legs that rest dead straight': 'avatars/vrm/workboy.vrm'
}
const isFeminine = (file: string) => /Female|rpm|aria|maya/.test(file)
const EVERY = Object.entries({ ...GESTURES, waiting: WAITING }).flatMap(([name, cuts]) =>
  cuts.map((cut, i) => ({ name: cuts.length > 1 ? `${name} ${i + 1}` : name, cut }))
)

/** Frames a second, for the clips and for playing them: enough to see a fault, and few enough to check them all. */
const FPS = 10
const FRONT = new Vector3(0, 0, 1)
const still: BodyStep = {
  speed: 0,
  travelled: 0,
  turned: 0,
  posture: 'stand',
  progress: 0,
  seat: 0.48,
  size: 1,
  gesture: 0
}

const files = new Map<string, ReturnType<typeof read>>()
const read = async (file: string) => {
  const gltf = await loadClips(`animations/${file}`)
  return { ...gltf, rig: (await sourceRig(gltf))! }
}
const open = (file: string) => {
  if (!files.has(file)) files.set(file, read(file))
  return files.get(file)!
}
const setOf = (feminine: boolean) => `rocketbox/rocketbox-anims-${feminine ? 'female' : 'male'}.glb`

/** An avatar that can be asked for a gesture and looked at while it makes it. */
const actor = async (file: string) => {
  const feminine = isFeminine(file)
  const [{ root, rig }, set] = await Promise.all([loadBody(file), open(setOf(feminine))])
  const clips = measureClips(set.animations, set.scene)!
  const shape = new Shape(rig, root)
  const figure = new Figure(rig)
  const makeOver = async (cut: Cut) => {
    const source = await open(cut.file ?? setOf(feminine))
    return takeCut(cut, source.animations, source.rig, rig, feminine, FPS)!
  }
  const perform = async (cut: Cut, look: (time: number) => void) => {
    const body = new BodyMotion(rig, clips, shape)
    const gestures = new Gestures()
    const take = await makeOver(cut)
    gestures.begin(take, cut)
    const length = (take.duration * (cut.loops ?? 1)) / (cut.speed ?? 1)
    for (let time = 0; time < length + 0.8; time += 1 / FPS) {
      body.restore()
      body.update(1 / FPS, { ...still, acts: gestures.update(1 / FPS) })
      for (const joint of rig.order) figure.pose.turns[joint]!.copy(rig.nodes[joint]!.quaternion)
      figure.pose.hips.copy(rig.nodes.hips!.position).applyMatrix4(rig.hipsParent)
      figure.trace()
      look(time)
    }
    body.restore()
  }
  return { rig, shape, figure, feminine, makeOver, perform }
}

/** What no body does, as it stands in one frame. */
function faults(figure: Figure, shape: Shape): string[] {
  const { rig } = figure
  const found: string[] = []
  // Written so that a value that is not a number fails too.
  const judge = (what: string, value: number, least: number, most: number) => {
    if (!(value >= least && value <= most)) found.push(`${what} ${value.toFixed(2)}`)
  }
  const along = (from: Vector3, to: Vector3) => to.clone().sub(from).normalize()
  const degrees = (a: Vector3, b: Vector3) => (a.angleTo(b) * 180) / Math.PI
  /** How far a limb is folded about its own hinge, and how far to the side of it, degrees. */
  const folded = ([top, middle, end]: Limb) => {
    const rest = along(rig.joints[top]!.at, rig.joints[middle]!.at)
    // A forearm folds to the front of an arm that hangs, and a shin to the back.
    const hinge = (isLeg(top) ? FRONT.clone().cross(rest) : rest.cross(FRONT)).normalize()
    const [a, b, c] = [figure.at(top), figure.at(middle), figure.at(end)]
    const [upper, lower] = [along(a, b), along(b, c)]
    const bend = upper.clone().cross(lower).setLength(degrees(upper, lower))
    const own = bend.dot(hinge.applyQuaternion(figure.turned(top)))
    return { own, aside: Math.sqrt(Math.max(0, bend.lengthSq() - own * own)) }
  }
  shape.follow(figure)
  for (const side of sides) {
    const elbow = folded(armOf(side))
    judge(`${side} elbow, degrees`, elbow.own, -15, 155)
    // As far as some of the recordings go themselves, with an arm across the chest.
    judge(`${side} elbow, degrees aside`, elbow.aside, 0, 80)
    const hand = handOf(rig, side)
    if (hand) {
      const fingers = new Vector3(1, 0, 0).applyQuaternion(figure.turned(`${side}Hand`).multiply(hand))
      const forearm = along(figure.at(`${side}ForeArm`), figure.at(`${side}Hand`))
      judge(`${side} wrist, degrees`, degrees(fingers, forearm), 0, 90)
    }
    const knee = folded(legOf(side))
    judge(`${side} knee, degrees`, knee.own, -5, 162)
    // Bent double, the actors' own knees go a little to the side.
    judge(`${side} knee, degrees aside`, knee.aside, 0, 10 + 0.15 * knee.own)

    judge(`${side} sole, metres up`, shape.sole(figure, side), -0.03, 1)
    for (const part of ['Hand', 'Middle1', 'Middle3'] as const) {
      if (!rig.joints[`${side}${part}`]) continue
      const point = figure.at(`${side}${part}`)
      const inside = point.clone()
      shape.push(figure, point, 0, side)
      judge(`${side}${part}, metres into the body`, point.distanceTo(inside), 0, 0.015)
    }
  }
  return found
}

describe('every gesture there is', { timeout: 60_000 }, () => {
  it.each(Object.entries(AVATARS))('is one a body can make: %s', async (_kind, file) => {
    const { shape, figure, perform } = await actor(file)
    const wrong: string[] = []
    for (const { name, cut } of EVERY) {
      let hands: Vector3[] | undefined
      await perform(cut, (time) => {
        const found = faults(figure, shape)
        const now = sides.map((side) => figure.at(`${side}Hand`))
        // Nobody throws a hand about faster than this. It would be a jump from one pose to another.
        const speed = hands ? Math.max(...now.map((hand, i) => hand.distanceTo(hands![i]))) * FPS : 0
        if (speed > 7) found.push(`a hand, metres a second ${speed.toFixed(1)}`)
        hands = now
        wrong.push(...found.map((fault) => `${name} at ${time.toFixed(1)} s: ${fault}`))
      })
    }
    expect(wrong).toEqual([])
  })

  it.each(['Mixamo', 'VRM 1'] as const)('stands on its feet as the recording does: %s', async (kind) => {
    const { figure, feminine, makeOver, perform } = await actor(AVATARS[kind])
    /** How far a foot goes over the floor in a second while it is on it. */
    const slide = (track: Vector3[]) => {
      const floor = track.reduce((low, { y }) => Math.min(low, y), Infinity) + 0.015
      const steps = track.slice(1).flatMap((toe, i) => {
        const was = track[i]
        return toe.y < floor && was.y < floor ? [Math.hypot(toe.x - was.x, toe.z - was.z) * FPS] : []
      })
      return steps.reduce((sum, step) => sum + step, 0) / steps.length
    }
    for (const { name, cut } of EVERY) {
      if (!cut.legs) continue
      const { rig, animations } = await open(cut.file!)
      const take = takeOf(animations[0], rig)
      const pose = emptyPose(rig.order)
      const [from] = spanOf(cut, feminine)
      const [rise, fall] = cut.ease ?? [0.4, 0.6]
      const { duration } = await makeOver(cut)
      const recorded: Vector3[] = []
      const made: Vector3[] = []
      const size = figure.rig.joints.hips!.at.y / rig.joints.hips!.at.y
      let tilt = 0
      let off = 0
      await perform(cut, (time) => {
        const moment = (time + 1 / FPS) * (cut.speed ?? 1)
        if (time < rise || moment > duration - fall) return
        made.push(figure.at('leftToe'))
        readTake(take, from + moment, pose)
        recorded.push(placeOf(rig, pose.turns, pose.hips, 'leftToe'))
        const turned = pose.turns.leftFoot!.clone().multiply(rig.joints.leftFoot!.world.clone().invert())
        tilt += figure.turned('leftFoot').angleTo(turned)
        // The hips stay over the feet where the recording has them, or the legs would lean.
        const over = figure.pose.hips.clone().sub(made.at(-1)!)
        off += over
          .addScaledVector(pose.hips.sub(recorded.at(-1)!), -size)
          .setY(0)
          .length()
      })
      expect(slide(made), name).toBeLessThan(slide(recorded) + 0.08)
      expect(tilt / made.length, name).toBeLessThan(0.04)
      expect(off / made.length, name).toBeLessThan(0.06)
    }
  })

  it('ends where it began when it goes round more than once', async () => {
    const { rig, makeOver } = await actor(AVATARS.Mixamo)
    for (const { name, cut } of EVERY.filter(({ cut }) => cut.loops)) {
      const take = await makeOver(cut)
      const hands = (time: number) => {
        const { turns, hips } = readTake(take, time, emptyPose(rig.order))
        return sides.map((side) => placeOf(rig, turns, hips, `${side}Hand`))
      }
      const ends = hands(take.duration)
      hands(0).forEach((hand, i) => expect(hand.distanceTo(ends[i]), name).toBeLessThan(0.002))
    }
  })

  it('leaves the ground for a jump, and comes down where it was', async () => {
    const { shape, figure, perform } = await actor(AVATARS.Mixamo)
    const up: number[] = []
    const ahead: number[] = []
    await perform(GESTURES.jump[0], () => {
      up.push(Math.min(...sides.map((side) => shape.sole(figure, side))))
      ahead.push(figure.pose.hips.z)
    })
    expect(Math.max(...up)).toBeGreaterThan(0.02)
    expect(up.at(-1)).toBeLessThan(0.01)
    expect(Math.abs(ahead.at(-1)! - ahead[0])).toBeLessThan(0.05)
  })

  it.each(['Mixamo', 'VRM 0', 'VRM 1'] as const)(
    'yawns behind its hand, with its eyes free: %s',
    async (kind) => {
      const { rig, figure, perform } = await actor(AVATARS[kind])
      await perform(GESTURES.yawn[0], (time) => {
        if (time < 2.4 || time > 3.4) return
        const byFace = (joint: Joint) =>
          figure.at(joint).sub(figure.at('head')).applyQuaternion(figure.turned('head').invert())
        // From the eyes it is 7 cm down to a mouth and 11 to a chin.
        const down = rig.eyes! - byFace('rightMiddle1').y
        expect(down).toBeGreaterThan(0.085)
        expect(down).toBeLessThan(0.115)
        expect(byFace('rightMiddle3').y).toBeLessThan(rig.eyes!)
      })
    }
  )

  it.each(['Rocketbox', 'Mixamo', 'VRM 0', 'VRM 1'] as const)(
    'holds its hand and lays its fingers as the recording does: %s',
    async (kind) => {
      const { makeOver } = await actor(AVATARS[kind])
      const lie = (take: Take, time: number) => {
        const { rig } = take
        const { turns, hips } = readTake(take, time, emptyPose(rig.order))
        const at = (joint: Joint) => placeOf(rig, turns, hips, joint)
        const palm = turns
          .rightHand!.clone()
          .multiply(rig.joints.rightHand!.world.clone().invert())
          .multiply(handOf(rig, 'right')!)
        const back = palm.clone().invert()
        const fingers = (['Index', 'Middle', 'Ring', 'Pinky'] as const).map((finger) =>
          at(`right${finger}2`)
            .sub(at(`right${finger}1`))
            .applyQuaternion(back)
        )
        return { palm, fingers }
      }
      for (const cut of [GESTURES.peace[0], GESTURES.salute[0]]) {
        const { rig, animations } = await open(cut.file!)
        const [recorded, made] = [takeOf(animations[0], rig), await makeOver(cut)]
        for (let time = 0.5; time < 2.5; time += 0.5) {
          const [was, now] = [lie(recorded, cut.span[0] + time), lie(made, time)]
          // A hand at the face goes with it, and the face is kept to the front.
          expect(now.palm.angleTo(was.palm)).toBeLessThan(0.35)
          now.fingers.forEach((finger, i) => expect(finger.angleTo(was.fingers[i])).toBeLessThan(0.05))
        }
      }
    }
  )

  it('goes on standing on both feet under a gesture of the arms', async () => {
    const { rig, figure, perform } = await actor(AVATARS['VRM 0'])
    const rest = (['leftFoot', 'rightFoot'] as const).map((joint) => rig.joints[joint]!.at)
    await perform(GESTURES.gasp[0], () => {
      ;(['leftFoot', 'rightFoot'] as const).forEach((joint, i) =>
        expect(figure.at(joint).distanceTo(rest[i])).toBeLessThan(0.02)
      )
    })
  })
})

describe('Gestures', () => {
  const take = { name: 'made up', duration: 2, rig: {} as never, turns: {} }
  const run = (gestures: Gestures, seconds: number) => {
    const shares: number[] = []
    for (let time = 0; time < seconds - 0.001; time += 0.05) {
      const [act] = gestures.update(0.05)
      shares.push(act?.share ?? 0)
    }
    return shares
  }

  it('comes in, holds and goes out again within the length of its clip', () => {
    const gestures = new Gestures()
    gestures.begin(take, { span: [0, 2], ease: [0.4, 0.6] })
    const shares = run(gestures, 2.2)
    expect(shares[0]).toBeLessThan(0.1)
    expect(shares[Math.round(0.5 / 0.05)]).toBe(1)
    expect(shares[Math.round(1.3 / 0.05)]).toBe(1)
    expect(shares.at(-1)).toBe(0)
    expect(gestures.busy).toBe(false)
  })

  it('goes round as often as its cut says, at the speed it says', () => {
    const gestures = new Gestures()
    gestures.begin(take, { span: [0, 2], loops: 3, speed: 2 })
    const times: number[] = []
    let ran = 0
    for (; ran < 10; ran += 0.05) {
      const [act] = gestures.update(0.05)
      if (!act) break
      times.push(act.time)
    }
    expect(ran).toBeCloseTo(3, 0)
    expect(times.filter((time, i) => i && time < times[i - 1])).toHaveLength(2)
  })

  it('lets go of one gesture while the next comes in', () => {
    const gestures = new Gestures()
    gestures.begin(take, { span: [0, 2] })
    run(gestures, 1)
    gestures.begin({ ...take, name: 'next' }, { span: [0, 2] })
    const both = gestures.update(0.1)
    expect(both.map(({ take: { name } }) => name)).toEqual(['made up', 'next'])
    expect(both[0].share).toBeLessThan(1)
    run(gestures, 0.6)
    expect(gestures.update(0.05).map(({ take: { name } }) => name)).toEqual(['next'])
  })

  it('stops when it is told to', () => {
    const gestures = new Gestures()
    gestures.begin(take, { span: [0, 2] })
    run(gestures, 1)
    gestures.end()
    expect(gestures.busy).toBe(false)
    expect(run(gestures, 0.5).at(-1)).toBe(0)
  })
})

describe('another', () => {
  it('never gives the same one twice running, and gives them all', () => {
    const seen = new Set<Cut>()
    let last: Cut | undefined
    for (let i = 0; i < 200; i++) {
      const next = another(GESTURES.dance, last)
      expect(next).not.toBe(last)
      seen.add((last = next))
    }
    expect(seen.size).toBe(GESTURES.dance.length)
  })

  it('has no choice with only one', () => {
    const [bow] = GESTURES.bow
    expect(another(GESTURES.bow, bow)).toBe(bow)
  })
})
