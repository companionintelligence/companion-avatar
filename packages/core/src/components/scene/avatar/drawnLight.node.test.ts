import { MToonMaterial } from '@pixiv/three-vrm'
import { MeshStandardMaterial } from 'three'
import { describe, expect, it } from 'vitest'

import { lightByAngle } from './drawnLight'

describe('the light on a drawn avatar', () => {
  it('counts by its angle, in the shader that three-vrm has now', () => {
    const drawn = new MToonMaterial()
    const before = drawn.fragmentShader
    lightByAngle([drawn, new MeshStandardMaterial()])
    expect(drawn.fragmentShader).not.toBe(before)
    expect(drawn.fragmentShader).not.toContain('getDiffuse( material, shading, directLight.color )')

    const once = drawn.fragmentShader
    lightByAngle([drawn])
    expect(drawn.fragmentShader).toBe(once)
  })

  // With half of it, the lamps around a room burned the red out of two thirds of a drawn face.
  it('counts in full from the front, for a quarter from the side and not at all from behind', () => {
    const drawn = new MToonMaterial()
    lightByAngle([drawn])
    const [, share] = drawn.fragmentShader.match(/directLight\.color \* (.+) \);/)!
    const smoothstep = (a: number, b: number, x: number) => ((x - a) / (b - a)) ** 2 * (3 - (2 * (x - a)) / (b - a))
    const at = new Function('dotNL', 'pow2', 'smoothstep', `return ${share}`)
    const from = (dotNL: number) => at(dotNL, (x: number) => x * x, smoothstep)
    expect([from(1), from(0), from(-1)]).toEqual([1, 0.25, 0])
  })

  it('takes an avatar without drawn materials', () => {
    expect(() => lightByAngle(undefined)).not.toThrow()
  })
})
