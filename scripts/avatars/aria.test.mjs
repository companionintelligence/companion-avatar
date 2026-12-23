/** Whether Aria's hair, eyes, teeth and dress go with her skin, in the file that is shipped. */
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { openModel } from './model.mjs'
import { above, isRim, surface, weld } from './surface.mjs'

const { gltf, read } = openModel(
  fileURLToPath(new URL('../../assets/avatars/humgen-aria-03.vrm', import.meta.url))
)
const { materials, meshes, nodes } = gltf
const { preset, custom } = gltf.extensions.VRMC_vrm.expressions

const nodeOf = (name) => nodes.findIndex((node) => node.name === name)
const partOf = (node) => meshes[nodes[node].mesh].primitives[0]
const pointsOf = (name) => read(partOf(nodeOf(name)).attributes.POSITION)
const HAIR = ['Haircards', 'HG_Haircap_Brows', 'HG_Haircap_Eyelashes']

/** The points of a piece while a face shape is at its full weight. */
const during = (shape, name) => {
  const node = nodeOf(name)
  const points = pointsOf(name)
  for (const bind of shape.morphTargetBinds.filter((one) => one.node === node)) {
    const moves = read(partOf(node).targets[bind.index].POSITION)
    moves.forEach((move, i) => (points[i] += move * bind.weight))
  }
  return points
}
/** How far each point of a piece goes along an axis, in millimetres. */
const travel = (shape, name, axis) => {
  const rest = pointsOf(name)
  return [...during(shape, name)].flatMap((value, i) => (i % 3 === axis ? [(value - rest[i]) * 1000] : []))
}

describe('Aria, from near', () => {
  it.each(HAIR)('%s has the place of her eyes', (name) => {
    const { translation, rotation, scale } = nodes[nodeOf('HG_Eyes')]
    expect(nodes[nodeOf(name)]).toMatchObject({ translation, rotation, scale })
  })

  it.each(HAIR)('%s is drawn over the skin, not cut out', (name) => {
    for (const { material } of meshes[nodes[nodeOf(name)].mesh].primitives) {
      expect(materials[material]).toMatchObject({ alphaMode: 'BLEND' })
    }
  })

  it('makes each sound with one shape of her mouth, and has a smile', () => {
    const body = nodeOf('HG_Body')
    const { aa, ih, ou, ee, oh } = preset
    for (const shape of [aa, ih, ou, ee, oh, custom.mouthSmileLeft, custom.mouthSmileRight]) {
      expect(shape?.morphTargetBinds.filter(({ node }) => node === body)).toHaveLength(1)
    }
  })

  it('moves her lashes with the lids, her teeth with the jaw, and her eyes with a look', () => {
    expect(Math.min(...travel(preset.blink, 'HG_Haircap_Eyelashes', 1))).toBeLessThan(-6)
    expect(Math.min(...travel(custom.jawOpen, 'HG_TeethLower', 1))).toBeLessThan(-10)
    expect(Math.max(...travel(preset.lookLeft, 'HG_Eyes', 0))).toBeGreaterThan(3)
  })

  it('has her dress over the skin at the neck', () => {
    const { attributes } = partOf(nodeOf('HG_Body'))
    const skin = surface(read(attributes.POSITION), read(attributes.NORMAL))
    const cloth = weld(pointsOf('HG_Dress.001'), read(partOf(nodeOf('HG_Dress.001')).indices))
    const neckline = cloth.filter(
      (place) => isRim(place) && place.point[1] > 1.45 && Math.abs(place.point[0]) < 0.13
    )
    expect(neckline.length).toBeGreaterThan(30)
    expect(Math.min(...neckline.map(({ point }) => above(point, skin).height))).toBeGreaterThan(0.002)
  })
})
