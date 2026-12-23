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

  it('takes an avatar without drawn materials', () => {
    expect(() => lightByAngle(undefined)).not.toThrow()
  })
})
