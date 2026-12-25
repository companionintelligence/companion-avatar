import { describe, expect, it } from 'vitest'
import { Group, Vector3 } from 'three'
import { xrFraming } from './xrFraming'

describe('XR floor origin', () => {
  it.each([[0, 0.5], [0, -0.5], [0.3, 0.4], [0, 0]])(
    'faces the rig without putting the viewer at the head for horizontal offset %s, %s',
    (x, z) => {
      const target: [number, number, number] = [0.2, 1.65, -0.1]
      const origin = xrFraming(target, [target[0] + x, 1.9, target[2] + z])
      const feet = new Group()
      feet.position.set(...origin.position)
      feet.rotation.y = origin.rotation[1]
      const inViewerSpace = feet.worldToLocal(new Vector3(...target))
      expect(inViewerSpace.x).toBeCloseTo(0)
      expect(inViewerSpace.y).toBeCloseTo(1.65)
      expect(inViewerSpace.z).toBeCloseTo(-1.8)
      if (x || z) expect((feet.position.x - target[0]) * x + (feet.position.z - target[2]) * z).toBeGreaterThan(0)
    }
  )
})
