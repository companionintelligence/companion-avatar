import { Quaternion, SkinnedMesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { loadBody } from '../../../../../engine/src/motion/testing'
import { isFeminineAvatar } from './AvatarOptions'
import { fitHead, headBasis } from './neuralBodyFit'
import { floatsWithoutBody, neuralBodyFor } from './orb/orbCatalog'
import { headFiles } from './orb/bodies/headFiles'

describe('Gaussian heads on animated bodies', () => {
  it('routes only calibrated heads to the humanoid gesture and reach controls', () => {
    expect(new Set([...headFiles.keys()].map(neuralBodyFor)).size).toBe(4)
    expect(floatsWithoutBody('orb:local-1')).toBe(true)
    expect(floatsWithoutBody('orb:green')).toBe(true)
    expect(floatsWithoutBody('regular.glb')).toBe(false)
  })

  it.each([...headFiles.keys()])(
    'uses the bind pose and restores the original mesh for %s',
    async (source) => {
      const url = neuralBodyFor(source)!
      expect(floatsWithoutBody(source)).toBe(false)
      const female = isFeminineAvatar(url)
      const { root } = await loadBody(url.slice('/assets/'.length))
      const bone = root.getObjectByName('Bip01_Head')!
      const axis = headBasis(female)
      expect(Math.abs(axis.dot(bone.getWorldQuaternion(new Quaternion())))).toBeGreaterThan(0.999)
      const eye = root.getObjectByName('Bip01_LEye')!.getWorldPosition(new Vector3())
      const offset = bone.worldToLocal(eye).applyQuaternion(axis)
      expect(offset.x).toBeCloseTo(0.03, 2)
      expect(offset.y).toBeCloseTo(female ? 0.09 : 0.1, 2)

      // The Node loader strips the GLB materials. On all four bodies the first skinned
      // primitive carries the head, and some have a separate, cutout hair or eyelash mesh.
      const parts: SkinnedMesh[] = []
      root.traverse((node) => {
        if (node instanceof SkinnedMesh) parts.push(node)
      })
      const head = parts[0]
      const lashes = parts.find((part) => part.geometry.attributes.position.count < 1000)
      head.material = head.material.clone()
      head.material.name = 'test_head'
      if (lashes) {
        lashes.material = lashes.material.clone()
        lashes.material.name = 'test_opacity'
      }
      const original = head.geometry
      const restore = fitHead(root, bone, female)
      expect(head.geometry.index!.count).toBeGreaterThan(0)
      expect(head.geometry.index!.count).toBeLessThan(original.index!.count / 2)
      expect(head.geometry.attributes.skinWeight).toBe(original.attributes.skinWeight)
      if (lashes) expect(lashes.visible).toBe(false)
      restore()
      expect(head.geometry).toBe(original)
      if (lashes) expect(lashes.visible).toBe(true)
    }
  )
})
