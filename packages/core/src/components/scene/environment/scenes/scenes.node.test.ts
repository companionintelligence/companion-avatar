import { describe, expect, it } from 'vitest'
import { checkStage, delta, Director, distance, heading, hear } from '@ci-avatar/engine/walk'

import { SCENES, sceneFor, sceneInUrl } from '.'

describe('the scenes', () => {
  it.each(SCENES.map((scene) => [scene.id, scene] as const))(
    '%s can be walked, and every place in it reached',
    (_, scene) => {
      expect(checkStage(scene.stage)).toEqual([])
    }
  )

  it.each(
    SCENES.flatMap((scene) =>
      scene.stage.things.map((thing) => [scene.label, thing.label, scene, thing] as const)
    )
  )('%s: whoever shows the %s stands to one side of it', (_, __, { look, stage }, { at, stand, size }) => {
    const visitor = { x: stage.start.x, z: stage.start.z + look.cameraDistance }
    const thing = { x: at[0], z: at[2] }
    const [near, far] = [distance(visitor, stand), distance(visitor, thing)]
    if (near > far) return
    // How wide the thing looks at the avatar's distance, where the avatar itself covers half a metre.
    const wide = ((size?.[0] ?? 0.2) * near) / far
    const beside = Math.abs(delta(heading(visitor, stand), heading(visitor, thing))) * near
    const hidden = Math.min(0.5, 0.25 + wide / 2 - beside) / wide
    expect(hidden).toBeLessThan(0.6)
  })

  it('have ids, labels and descriptions of their own', () => {
    for (const key of ['id', 'label', 'about'] as const)
      expect(new Set(SCENES.map((scene) => scene[key])).size).toBe(SCENES.length)
  })

  it.each(
    SCENES.flatMap((scene) =>
      scene.stage.things.map((thing) => [scene.label, thing.label, scene, thing] as const)
    )
  )('%s: "show me the …" finds the %s', (_, __, scene, thing) => {
    const vocabulary = new Director(scene.stage).vocabulary()
    for (const word of thing.words) {
      const { actions, question } = hear(`Show me the ${word}`, vocabulary)
      expect({ word, actions, question }).toEqual({
        word,
        actions: [{ do: 'show', what: thing.id }],
        question: ''
      })
    }
  })

  it('have something to say about everything they show', () => {
    for (const scene of SCENES)
      for (const thing of scene.stage.things) expect(thing.line, thing.id).toMatch(/[.!?]$/)
  })

  it('open from an address, by any spelling in use', () => {
    expect(sceneInUrl('?env=retrofutura')).toBe('retrofutura')
    expect(sceneInUrl('?env=datacenter1970s')).toBe('datacenter-1970s')
    expect(sceneInUrl('?env=Kitchen')).toBe('kitchen')
    expect(sceneInUrl('?env=none')).toBe('none')
    expect(sceneInUrl('?env=nowhere')).toBeUndefined()
    expect(sceneInUrl('')).toBeUndefined()
    expect(sceneFor(undefined).id).toBe('none')
  })
})
