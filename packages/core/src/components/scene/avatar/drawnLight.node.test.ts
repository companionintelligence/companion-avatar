import { MToonMaterial } from '@pixiv/three-vrm'
import { MeshStandardMaterial } from 'three'
import { describe, expect, it } from 'vitest'

import { angleCounts, lightByAngle } from './drawnLight'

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

  /** How much of a lamp in front, at the side and behind reaches a spot, as the shader has it. */
  const shares = (angleCounts: number) => {
    const drawn = new MToonMaterial()
    lightByAngle([drawn])
    const [, share] = drawn.fragmentShader.match(/directLight\.color \* (.+) \);/)!
    const at = new Function('dotNL', 'angleCounts', 'pow2', 'mix', `return ${share}`)
    const mix = (a: number, b: number, t: number) => a + (b - a) * t
    return [1, 0, -1].map((dotNL) => at(dotNL, angleCounts, (x: number) => x * x, mix))
  }

  // With half of it, the lamps around a room burned the red out of two thirds of a drawn face.
  it('counts in full from the front, for a quarter from the side and not at all from behind', () => {
    expect(shares(1)).toEqual([1, 0.25, 0])
  })

  it('counts in full from everywhere where a single lamp is to show the colours as painted', () => {
    expect(shares(0)).toEqual([1, 1, 1])
  })

  it('is switched for all drawn avatars at once', () => {
    const drawn = [new MToonMaterial(), new MToonMaterial()]
    lightByAngle(drawn)
    for (const { uniforms } of drawn) expect(uniforms.angleCounts).toBe(angleCounts)
    expect(angleCounts.value).toBe(1)
  })

  it('takes an avatar without drawn materials', () => {
    expect(() => lightByAngle(undefined)).not.toThrow()
  })
})
