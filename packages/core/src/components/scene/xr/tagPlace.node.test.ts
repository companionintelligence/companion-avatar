import { Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import type { Thing } from '@ci-avatar/engine/walk'
import { hangTag } from './tagPlace'

const plate = { width: 130, height: 34 }
const eyes = { x: 0, y: 1.62, z: 1.8 }
const avatar = { x: 0, y: 1.6, z: 0 }
const thing = (at: Thing['at'], size: Thing['size'] = [0.9, 1.8, 0.8]): Thing => ({
  id: 'it',
  label: 'It',
  words: [],
  at,
  stand: { x: 0, z: 0 },
  line: '',
  size
})

/** The furthest left, right, down and up that these points are seen, as angles from the eyes. */
const seen = (points: Vector3[]) => {
  const from = new Vector3(eyes.x, eyes.y, eyes.z)
  const angles = points.map((point) => {
    const { x, y, z } = point.clone().sub(from)
    return { across: Math.atan2(x, -z), up: Math.atan2(y, Math.hypot(x, z)) }
  })
  const [across, up] = [angles.map((a) => a.across), angles.map((a) => a.up)]
  return [Math.min(...across), Math.max(...across), Math.min(...up), Math.max(...up)]
}
/** The corners of an upright plate that is turned to the eyes. */
const corners = ({ x, y, z }: { x: number; y: number; z: number }, wide: number, high: number) => {
  const turn = Math.atan2(eyes.x - x, eyes.z - z)
  return [-1, 1].flatMap((across) =>
    [-1, 1].map(
      (up) =>
        new Vector3(
          x + (Math.cos(turn) * across * wide) / 2,
          y + (up * high) / 2,
          z - (Math.sin(turn) * across * wide) / 2
        )
    )
  )
}
/** Whether a tag that hangs there lies over a face, from the chin to the hair. */
const covers = ({ scale, ...at }: ReturnType<typeof hangTag>, head: typeof avatar) => {
  const tag = seen(corners(at, (plate.width * scale) / 1000, (plate.height * scale) / 1000))
  const face = seen(corners({ ...head, y: head.y + 0.05 }, 0.2, 0.28))
  return tag[0] < face[1] && face[0] < tag[1] && tag[2] < face[3] && face[2] < tag[3]
}

describe('the name over a thing', () => {
  test('hangs just over it, in front of the wall behind it, and looks as big from anywhere', () => {
    const shelf = thing([2, 1, -2])
    for (const z of [1.8, 0, -1]) {
      const tag = hangTag(shelf, plate, { ...eyes, z }, { ...avatar, x: -3 })
      expect(tag.y).toBeGreaterThan(1.9)
      expect(tag.y).toBeLessThan(2.15)
      expect(Math.hypot(tag.x - 2, tag.z + 2)).toBeCloseTo(0.45)
      expect(tag.scale).toBeCloseTo(Math.hypot(tag.x - eyes.x, tag.z - z))
    }
  })

  test('never lies over the avatar’s face, whatever the avatar stands in front of', () => {
    let would = 0
    for (let x = -3; x <= 3; x += 0.1)
      for (const [y, high] of [
        [0.3, 0.6],
        [0.9, 1.4],
        [1, 1.8],
        [1.5, 0.6],
        [2.2, 0.4]
      ])
        for (const head of [avatar, { x: 0.3, y: 1.45, z: -1 }, { x: -0.2, y: 0.8, z: 0.4 }]) {
          const it = thing([x, y, -4], [0.6, high, 0.5])
          expect(covers(hangTag(it, plate, eyes, head), head)).toBe(false)
          if (covers(hangTag(it, plate, eyes, { ...head, x: 9 }), head)) would++
        }
    // An avatar who is out of the way leaves the tag where it would lie over this face.
    expect(would).toBeGreaterThan(20)
  })

  test('stays by a low thing at the avatar’s feet', () => {
    const stool = thing([0, 0.3, -0.4], [0.4, 0.6, 0.4])
    expect(hangTag(stool, plate, eyes, avatar).y).toBeLessThan(0.8)
  })
})
