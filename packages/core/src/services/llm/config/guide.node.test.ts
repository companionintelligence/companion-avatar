import { beforeEach, describe, expect, it } from 'vitest'

import { AvatarOptions } from '../../../components/scene/avatar/AvatarOptions'
import { SCENES, sceneFor } from '../../../components/scene/environment/scenes'
import { CAST, characterFor } from '../../characters'
import { helpLine } from '../../stage/stageReplies'
import { director, enterStage, leaveStage, setStageStatus, takeOrders } from '../../stage/stageService'
import { guideReply, guideSentences, rolePrompt, toldHere } from './guide'

const hosted = SCENES.filter((scene) => scene.guide)
const [bay, kitchen, workshop, observatory, shop] = hosted
const lab = sceneFor('datacenter-1970s')

type Scene = (typeof SCENES)[number]
const ask = (scene: Scene, question: string, name?: string) => guideReply(scene, question, name)?.response
const lineOf = ({ stage, guide }: Scene, id: string) =>
  [...stage.things, ...(guide?.topics ?? [])].find((one) => one.id === id)!.line
/** What a host says of themselves, which leaves nothing for a pardon, a yes or a second try to go back to. */
const settle = () => ask(kitchen, 'Thank you!')

beforeEach(settle)

describe('a question to a host', () => {
  it('is matched on whole words', () => {
    expect(ask(bay, 'Is that a tape?')).toBe(lineOf(bay, 'tapes'))
    expect(ask(bay, 'Is that a tapestry?')).toBe(bay.guide!.otherwise)
    expect(ask(bay, "what's the green screen for")).toBe(lineOf(bay, 'screen'))
  })

  it('goes to the most particular thing it names', () => {
    expect(ask(bay, 'What do the other tape drives do?')).toBe(lineOf(bay, 'bay-two'))
    expect(ask(bay, 'What do the tape drives do?')).toBe(lineOf(bay, 'tapes'))
  })

  it('may be about one of a thing or about several', () => {
    expect(ask(kitchen, 'Are those pans copper?')).toBe(lineOf(kitchen, 'stove'))
    expect(ask(kitchen, 'Is that an onion?')).toBe(lineOf(kitchen, 'stove'))
  })

  it('is answered in no time, in the scene with the most to match', () => {
    const { user } = process.cpuUsage()
    for (let i = 0; i < 20; i++) ask(shop, `Why is there an umbrella number ${i} on the wall?`)
    // With a pattern for each phrase it took more than a thousand.
    expect((process.cpuUsage().user - user) / 1000).toBeLessThan(200)
  })

  it('is answered in the name of whoever is in the scene', () => {
    expect(ask(bay, 'Who are you?')).toContain('I’m June,')
    settle()
    expect(ask(bay, 'Who are you?', 'Theo')).toContain('I’m Theo,')
  })

  it('is about what somebody listens to only when that is the question', () => {
    expect(ask(bay, 'What are you listening to?')).toBe(lineOf(bay, 'sound'))
    expect(ask(shop, 'So what are you listening to today?')).toBe(lineOf(shop, 'pick'))
    for (const scene of [bay, shop])
      for (const said of [
        'Thanks for listening to me',
        'Are you listening to our conversation?',
        'Is Google listening to me?'
      ])
        expect([lineOf(bay, 'sound'), lineOf(shop, 'pick')], said).not.toContain(ask(scene, said))
  })

  it('is about the things alone in a scene without a host', () => {
    expect(ask(lab, 'What is the plugboard for?')).toBe(lineOf(lab, 'plugboard'))
    expect(ask(lab, 'Who are you?')).toBeUndefined()
    expect(ask(sceneFor('none'), 'hello')).toBeUndefined()
  })

  it.each(hosted.map((scene) => [scene.label, scene] as const))(
    '%s: each question on a button gets an answer of its own',
    (_, scene) => {
      const { asks, hello, otherwise } = scene.guide!
      const answers = asks.map((one) => ask(scene, one.ask))
      expect(asks).toHaveLength(2)
      expect(new Set(answers).size).toBe(asks.length)
      for (const answer of answers) expect([hello, otherwise]).not.toContain(answer)
    }
  )
})

describe('small talk with a host', () => {
  const topics: Record<string, readonly string[]> = {
    how: [
      'How are you?',
      'Good evening! How are you?',
      'good morning how are you',
      'how are u doing',
      'How was your day?',
      'Did you have a nice weekend?'
    ],
    real: [
      'Are you real?',
      'Are you a robot?',
      'How old are you?',
      'Do you remember me?',
      'Can you hear me?',
      'Who made this?',
      'Really?'
    ],
    thanks: [
      'Thank you',
      'thnak you',
      'Nice to meet you',
      'You’re so very kind',
      'You have a nice smile.',
      'I’m loving it here!',
      'Thanks {name}, that was lovely.'
    ],
    bye: [
      'Goodbye',
      'okay bye then',
      'Thanks, bye!',
      'See you tomorrow',
      'I’ve got to go',
      'Have a good evening',
      'Thanks, have a nice day!',
      'See you next week!',
      'I have to go, have a nice day!',
      'Have a lovely evening, {name}',
      'You have a good day now!'
    ]
  }
  const small = Object.entries(topics).flatMap(([id, all]) => all.map((question) => [question, id] as const))

  it.each(small)('“%s” gets the answer that a script has for it', (question, id) => {
    for (const scene of [kitchen, workshop, observatory, shop])
      expect(ask(scene, question.replace('{name}', characterFor(scene.host)!.name))).toBe(lineOf(scene, id))
  })

  it.each(small)('“%s” gets an answer from June, whose script has none', (question, id) => {
    const reply = ask(bay, question.replace('{name}', 'June'))
    if (id === 'real') expect(reply).toBe(bay.guide!.otherwise)
    else expect([undefined, bay.guide!.otherwise, bay.guide!.hello]).not.toContain(reply)
  })

  it.each(hosted.map((scene) => [scene.label, scene] as const))(
    '%s: a friendly word is taken for one, and not for a goodbye',
    (_, scene) => {
      const fresh = (text: string) => {
        settle()
        return ask(scene, text)
      }
      for (const text of ['I can see you!', 'Happy to see you', 'There you are'])
        expect(fresh(text), text).toBe(fresh('Hello'))
      for (const text of ['You have a nice smile', 'Great tour!', 'That was a lovely tour, thank you'])
        expect(fresh(text), text).toBe(fresh('Thanks'))
      for (const text of ['My daughter wants to see you dance', 'Do I have to go to the shop?'])
        expect(fresh(text), text).toBe(scene.guide!.otherwise)
    }
  )

  it('does not take the place of what is asked about the scene', () => {
    expect(ask(kitchen, 'Good morning, what’s for supper?')).toBe(lineOf(kitchen, 'supper'))
    expect(ask(workshop, 'Hello! Is that your bike?')).toBe(lineOf(workshop, 'bicycle'))
    expect(ask(observatory, 'Can you see Jupiter tonight?')).toBe(lineOf(observatory, 'orrery'))
    expect(ask(observatory, 'Is it a good night for stars?')).toBe(lineOf(observatory, 'sky'))
    expect(ask(bay, 'Do you hear that hum?')).toBe(lineOf(bay, 'sound'))
  })

  it.each([
    'Who won the world cup?',
    'What’s the capital of France?',
    'You’re an idiot',
    'Is there a bathroom?',
    'I have a good feeling about this.'
  ])('leaves “%s” to the answer that says there is none', (question) => {
    for (const scene of hosted) expect(ask(scene, question)).toBe(scene.guide!.otherwise)
  })

  // "Sign" was read as "sing", "letter" as "later", "die" as "died" and "god" as "good".
  it('takes no real word for a slip of another', () => {
    for (const question of [
      'What does the sign say?',
      'I got a letter',
      'It’s late',
      'Do plants die?',
      'Oh god'
    ])
      for (const scene of [bay, workshop, observatory])
        expect(ask(scene, question)).toBe(scene.guide!.otherwise)
    expect(ask(shop, 'What does the sign say?')).toBe(lineOf(shop, 'neon'))
    expect(ask(kitchen, 'Do plants die?')).toBe(lineOf(kitchen, 'herbs'))
  })

  it('is kind about bad news, whatever else is in it', () => {
    for (const question of [
      'I’m feeling so sad',
      'My mum died last week.',
      'My gran died and left me her old radio'
    ])
      for (const scene of hosted) expect(guideReply(scene, question)?.emotion).toBe('sad')
    // A phone that dies is only a visitor who may be gone in a moment.
    for (const scene of hosted) {
      const farewell = ask(scene, 'Goodbye')
      settle()
      expect(ask(scene, 'My phone is dying, hold on')).toBe(farewell)
      settle()
    }
  })

  it('takes thanks being answered for what it is', () => {
    for (const scene of hosted)
      for (const question of ['You’re welcome!', 'No problem', 'Don’t mention it']) {
        expect(ask(scene, question), question).toBe('Ready when you are.')
        settle()
      }
  })

  it('gives a name of its own, and never what an avatar is called in a list', () => {
    for (const scene of hosted) {
      expect(ask(scene, 'Who are you?', 'Aria')).toContain('I’m Aria')
      settle()
      expect(ask(scene, 'Who are you?', 'Violet Orb')).toContain('I’m your guide')
      settle()
    }
  })

  it('does not greet the same person twice', () => {
    for (const scene of hosted) {
      const { hello } = scene.guide!
      const greeting = ask(scene, 'Hello')
      expect(greeting).toContain(hello.slice(0, 5))
      for (const question of ['Who are you?', 'Where are we?', 'Hello!']) {
        expect(ask(scene, question), question).not.toBe(greeting)
        settle()
        expect(ask(scene, question), question).toBe(greeting)
      }
    }
  })

  it('goes on from what was said last', () => {
    ask(kitchen, 'Hello')
    expect(ask(kitchen, 'Yes, please')).toBe(lineOf(kitchen, 'supper'))
    expect(ask(kitchen, 'Tell me more')).toBe(lineOf(kitchen, 'herbs'))
    expect(ask(kitchen, 'Pardon?')).toBe(lineOf(kitchen, 'herbs'))
    // The line about a thing is said on the way to it, and not as an answer.
    director.enter(kitchen.stage)
    director.order([{ do: 'show', what: 'radio' }])
    for (let i = 0; i < 600; i++) director.tick(1 / 60, { viewer: { x: 0, z: 2 }, look: 0 })
    expect(ask(kitchen, 'Say that again')).toBe(lineOf(kitchen, 'radio'))
    director.order([{ do: 'help' }])
    expect(ask(kitchen, 'Pardon?')).toBe(helpLine(kitchen.stage))
  })

  it('offers something when it has no answer twice running', () => {
    for (const scene of hosted) {
      const [first, second, third] = ['Why?', 'What’s two plus two?', 'And who won?'].map((one) =>
        ask(scene, one)
      )
      expect([first, third]).toEqual([scene.guide!.otherwise, scene.guide!.otherwise])
      expect(helpLine(scene.stage)).toContain(second)
    }
  })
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
  it('is June’s part in her own scene, word for word', () => {
    expect(rolePrompt(bay)).toBe(
      'You play June, the woman operating Bay 07, a fictional 1976 computer room. You are an AI guide. Give a warm, precise reply in one or two short spoken sentences. The visitor can see six twin-reel tape drives, an amber status panel and two green monitors. Speak of the place only when you are asked about it, one detail at a time. Never claim to have accessed real records or controlled hardware.'
    )
  })

  it.each(SCENES.map((scene) => [scene.label, scene] as const))(
    '%s: is what the avatar has just said of a thing the visitor points at, and never asked what it is',
    (_, { stage }) => {
      enterStage(stage)
      setStageStatus({ ready: true })
      const eyes = { viewer: { x: stage.start.x, z: stage.start.z + 1.8 }, look: Math.PI }
      director.tick(0.05, eyes)
      for (const { at, label, line } of stage.things) {
        const pointing = { ...eyes, aim: { x: at[0], z: at[2] } }
        director.tick(0.05, pointing)
        expect(takeOrders('What’s that?')?.question, label).toBe('')
        director.tick(0.05, pointing)
        expect(toldHere()?.line, label).toBe(line)
      }
      leaveStage()
    }
  )

  it('is who the avatar is, wherever they are', () => {
    for (const { source, name } of CAST) {
      expect(rolePrompt(undefined, source)).toContain(`You play ${name},`)
      expect(rolePrompt(undefined, source)).not.toContain('The visitor can see')
      expect(rolePrompt(bay, source)).toContain('The visitor can see')
    }
  })

  it('gives an avatar with no part its name, and a guide’s part only where there is something to see', () => {
    for (const nowhere of [undefined, sceneFor('none')]) {
      expect(rolePrompt(nowhere, AvatarOptions.Aria)).toBe('Your name is Aria.')
      expect(rolePrompt(nowhere, 'orb:violet')).toBeUndefined()
      expect(rolePrompt(nowhere, 'https://example.com/me.vrm')).toBeUndefined()
    }
    expect(rolePrompt(bay, AvatarOptions.Aria)).toMatch(/^You are an AI guide called Aria\./)
    expect(rolePrompt(bay, 'orb:violet')).toMatch(/^You are an AI guide\./)
    expect(rolePrompt(bay, 'https://example.com/me.vrm')).toMatch(/^You are an AI guide\./)
  })

  it('names the things in a scene that has no host to describe it', () => {
    expect(rolePrompt(lab, AvatarOptions.Aria)).toContain(
      'The visitor can see the RAMAC 305, the disk storage, the tape unit, the Xerox Alto'
    )
  })
})
