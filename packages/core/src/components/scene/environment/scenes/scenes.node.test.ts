import { describe, expect, it } from 'vitest'
import { checkStage, Director, hear } from '@ci-avatar/engine/walk'

import { SCENES, sceneFor, sceneInUrl } from '.'

describe('the scenes', () => {
  it.each(SCENES.map((scene) => [scene.id, scene] as const))(
    '%s can be walked, and every place in it reached',
    (_, scene) => {
      expect(checkStage(scene.stage)).toEqual([])
    }
  )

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
    expect(sceneInUrl('?env=none')).toBe('none')
    expect(sceneInUrl('?env=nowhere')).toBeUndefined()
    expect(sceneInUrl('')).toBeUndefined()
    expect(sceneFor(undefined).id).toBe('none')
  })
})
