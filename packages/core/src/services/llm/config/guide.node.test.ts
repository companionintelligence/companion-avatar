import { describe, expect, it } from 'vitest'

import { AvatarOptions } from '../../../components/scene/avatar/AvatarOptions'
import { SCENES, sceneFor } from '../../../components/scene/environment/scenes'
import { CAST, characterFor } from '../../characters'
import { guideReply, guideSentences, mentions, rolePrompt } from './guide'

const hosted = SCENES.filter((scene) => scene.guide)
const bay = sceneFor('retrofutura')

describe('a question to a host', () => {
  it('is matched on whole words', () => {
    expect(mentions('is that a tape?', 'tape')).toBe(true)
    expect(mentions('is that a tapestry?', 'tape')).toBe(false)
    expect(mentions("what's the green screen for", 'green screen')).toBe(true)
  })

  it('goes to the most particular thing it names', () => {
    const lineOf = (id: string) => bay.stage.things.find((thing) => thing.id === id)!.line
    expect(guideReply(bay, 'What do the other tape drives do?')?.response).toBe(lineOf('bay-two'))
    expect(guideReply(bay, 'What do the tape drives do?')?.response).toBe(lineOf('tapes'))
  })

  it('is answered in the name of whoever is in the scene', () => {
    expect(guideReply(bay, 'Who are you?')?.response).toContain('I’m June,')
    expect(guideReply(bay, 'Who are you?', 'Theo')?.response).toContain('I’m Theo,')
    // A model loaded from an address has no name.
    for (const scene of hosted)
      for (const question of ['hello', 'anything else?'])
        expect(guideReply(scene, question, '')?.response).not.toContain('{')
  })

  it('has no scripted answer in a scene without a host', () => {
    expect(guideReply(sceneFor('none'), 'hello')).toBeUndefined()
  })

  it.each(hosted.map((scene) => [scene.label, scene] as const))(
    '%s: each question on a button gets an answer of its own',
    (_, scene) => {
      const { asks, hello, otherwise } = scene.guide!
      const answers = asks.map(({ ask }) => guideReply(scene, ask)!.response)
      expect(asks).toHaveLength(2)
      expect(new Set(answers).size).toBe(asks.length)
      for (const answer of answers) expect([hello, otherwise]).not.toContain(answer)
    }
  )
})

describe('what a host says', () => {
  it.each(hosted.map((scene) => [scene.label, scene] as const))('%s: can be recorded', (_, scene) => {
    expect(characterFor(scene.host), 'the host is one of the cast').toBeDefined()
    for (const sentence of guideSentences(scene)) {
      // One sentence to a recording, so no full stops inside, and nothing a voice would have to spell out.
      expect(sentence).toMatch(/^[^.!?]+[.!?]$/)
      expect(sentence).not.toMatch(/\d|[A-Z]{3}|[()[\]{}&%/]/)
      expect(sentence.length).toBeLessThan(170)
    }
  })
})

describe('what a connected model is told', () => {
  it('is June’s part in her own scene, word for word as before', () => {
    expect(rolePrompt(bay)).toBe(
      'You play June, the woman operating Bay 07, a fictional 1976 computer room. You are an AI guide. Give a warm, precise reply in one or two short spoken sentences. The visitor can see six twin-reel tape drives, an amber status panel and two green monitors. Explain one tangible detail at a time. Never claim to have accessed real records or controlled hardware.'
    )
  })

  it('is who the avatar is, wherever they are', () => {
    for (const { source, name } of CAST) {
      expect(rolePrompt(undefined, source)).toContain(`You play ${name},`)
      expect(rolePrompt(undefined, source)).not.toContain('The visitor can see')
      expect(rolePrompt(bay, source)).toContain('The visitor can see')
    }
  })

  it('leaves an avatar with no part alone, except about the room it is in', () => {
    expect(rolePrompt(undefined, AvatarOptions.Aria)).toBeUndefined()
    expect(rolePrompt(sceneFor('none'), AvatarOptions.Aria)).toBeUndefined()
    expect(rolePrompt(bay, AvatarOptions.Aria)).toMatch(/^You are an AI guide called Aria\./)
    expect(rolePrompt(bay, 'https://example.com/me.vrm')).toMatch(/^You are an AI guide\./)
  })
})
