import { describe, expect, it } from 'vitest'

import { Onlooker, carry, lookAngles, wasDrag, type Anchor } from './onlooker'

const half = Math.tan((25 * Math.PI) / 180)
const lens = { half, far: 4.2 }
const standing = { x: 0, z: 0, head: 1.6, active: false }

describe('the flat-screen camera', () => {
  const view = () => ({ camera: { x: 0, y: 1.6, z: 2.27 }, target: { x: -0.24, y: 1.4, z: 0 } })
  const run = (
    eye: Onlooker,
    { camera, target }: ReturnType<typeof view>,
    seconds: number,
    at = standing
  ) => {
    for (let i = 0; i < seconds * 60; i++) eye.update(1 / 60, at, camera, target, lens)
  }
  const apart = ({ camera, target }: ReturnType<typeof view>) =>
    Math.hypot(camera.x - target.x, camera.z - target.z)
  /** How much of the picture above its middle the top of the head takes up: 1 is the top edge. */
  const crown = (picture: ReturnType<typeof view>, head: number) => {
    const rise = (height: number) => Math.atan2(height - picture.camera.y, apart(picture))
    return Math.tan(rise(head * 1.12) - rise(picture.target.y)) / half
  }

  it('does not move while the avatar stands still', () => {
    const picture = view()
    run(new Onlooker(), picture, 2)
    expect(picture).toEqual(view())
  })

  it('stands where it is and turns with a short walk', () => {
    const { camera, target } = view()
    const eye = new Onlooker()
    for (let i = 0; i <= 60; i++)
      eye.update(1 / 60, { ...standing, x: i / 60, active: true }, camera, target, lens)
    expect(camera).toEqual(view().camera)
    // The room's framing keeps the avatar off centre, and still does.
    expect(target.x).toBeCloseTo(0.76, 6)
    expect(target.y).toBe(1.4)
  })

  it('comes along when it is left behind, without catching up', () => {
    const picture = view()
    const eye = new Onlooker()
    for (let i = 0; i <= 900; i++)
      eye.update(
        1 / 60,
        { ...standing, z: -Math.min(6, i / 60), active: true },
        picture.camera,
        picture.target,
        lens
      )
    expect(apart(picture)).toBeCloseTo(4.2, 1)
    expect(picture.camera.y).toBe(1.6)
  })

  it('steps back once from a close-up to show the whole body, and leaves the view alone after that', () => {
    const picture = view()
    picture.camera.z = 0.73
    const eye = new Onlooker()
    eye.stepBack(2.9)
    run(eye, picture, 4)
    expect(apart(picture)).toBeGreaterThan(2.87)
    expect(picture.target.y).toBeCloseTo(0.96, 2)
    expect(eye.stepping).toBe(false)
    picture.camera.z = 1
    run(eye, picture, 1)
    expect(picture.camera.z).toBe(1)
  })

  it('never steps in', () => {
    const picture = view()
    picture.camera.z = 3.6
    const eye = new Onlooker()
    eye.stepBack(2.9)
    run(eye, picture, 4)
    expect(picture.camera.z).toBe(3.6)
  })

  it('keeps the face in the picture as the avatar comes close', () => {
    const picture = view()
    const eye = new Onlooker()
    eye.stepBack(2.9)
    run(eye, picture, 4)
    for (let i = 0; i <= 120; i++)
      eye.update(
        1 / 60,
        { ...standing, z: (i / 120) * 1.6, active: true },
        picture.camera,
        picture.target,
        lens
      )
    run(eye, picture, 2, { ...standing, z: 1.6 })
    expect(crown(picture, 1.6)).toBeLessThan(0.9)
  })

  it('looks up when the avatar grows out of a close-up', () => {
    const picture = view()
    picture.camera.z = 1
    run(new Onlooker(), picture, 3, { ...standing, head: 2.2, active: true })
    expect(crown(picture, 2.2)).toBeLessThan(0.9)
  })

  it('jumps where motion is to be reduced', () => {
    const picture = view()
    picture.camera.z = 0.73
    const eye = new Onlooker()
    eye.stepBack(2.9)
    eye.update(1 / 60, standing, picture.camera, picture.target, { ...lens, jump: true })
    expect(apart(picture)).toBeCloseTo(2.9, 6)
  })

  it('gives way to the visitor’s hand', () => {
    const picture = view()
    picture.camera.z = 0.73
    const eye = new Onlooker()
    eye.stepBack(2.9)
    eye.letGo()
    run(eye, picture, 1)
    expect(picture.camera.z).toBe(0.73)
    expect(picture.target.y).toBe(1.4)
  })
})

describe('a view that goes with the avatar', () => {
  const start: Anchor = { x: 0, y: 0, z: 0, yaw: 0, size: 1 }
  it('is the very same while nothing has moved', () => {
    expect(carry([0.123, 1.638, 0.5], start, { ...start })).toEqual([0.123, 1.638, 0.5])
  })

  it('is in front of it wherever it stands, and comes back the same', () => {
    // Facing the avatar's left, which is +X at yaw 0, from a metre away.
    const there: Anchor = { x: 2, y: -0.4, z: -3, yaw: Math.PI / 2, size: 1 }
    const moved = carry([0, 1.6, 1], start, there)
    ;[3, 1.2, -3].forEach((value, i) => expect(moved[i]).toBeCloseTo(value))
    carry(moved, there, start).forEach((value, i) => expect(value).toBeCloseTo([0, 1.6, 1][i]))
  })

  it('stands further off for a bigger avatar', () => {
    carry([0, 1.6, 1], start, { ...start, size: 1.5 }).forEach((value, i) =>
      expect(value).toBeCloseTo([0, 2.4, 1.5][i])
    )
  })
})

describe('where the eyes go', () => {
  const eye = { x: 0, y: 1.6, z: 0 }
  it('is straight ahead for a visitor in front at eye height', () => {
    expect(lookAngles(eye, 0, { x: 0, y: 1.6, z: 2 })).toEqual({ yaw: 0, pitch: 0, distance: 2 })
  })
  it('is to the left and up for something there', () => {
    const { yaw, pitch } = lookAngles(eye, 0, { x: 1, y: 2.6, z: 1 })
    expect(yaw).toBeCloseTo(Math.PI / 4)
    expect(pitch).toBeGreaterThan(0.5)
  })
  it('counts from the way the body faces, the short way round', () => {
    expect(lookAngles(eye, Math.PI, { x: 0, y: 1.6, z: -2 }).yaw).toBeCloseTo(0)
    expect(lookAngles(eye, 3, { x: Math.sin(-3), y: 1.6, z: Math.cos(-3) }).yaw).toBeCloseTo(0.283, 2)
  })
})

describe('telling a click from a drag', () => {
  it('counts the pixels a mouse or a finger has moved', () => {
    expect(wasDrag({ delta: 2 })).toBe(false)
    expect(wasDrag({ delta: 40 })).toBe(true)
  })
  it("takes a headset's ray, which has no pixels and throws when it is asked, as a click", () => {
    const ray = {
      get delta(): number {
        throw new Error('not supported')
      }
    }
    expect(wasDrag(ray)).toBe(false)
  })
})
