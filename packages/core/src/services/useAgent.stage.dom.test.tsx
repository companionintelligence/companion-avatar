import { act, renderHook } from '@testing-library/react'
import type { Stage } from '@ci-avatar/engine/walk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { PerformanceData } from './emote/emoteTypes'
import type { AgentConfig } from './useAgent'

/**
 * Orders to the avatar's body through the real agent: what the visitor types reaches the scene's director, the
 * avatar answers in its own words, and only real conversation goes to a model. The browser's audio and the proxy's
 * /api/chat and /api/tts are faked, and so are the face and body services, which import three.
 */

vi.mock('./emote/useEmoteService', () => {
  const performAction = (look: PerformanceData) => void looks.push(look)
  const service = { state: {}, actions: { performAction, reset: () => {}, onBargeIn: () => {} } }
  return { useEmoteService: () => service }
})
vi.mock('./visemes/useVisemeService', () => {
  const service = { state: {}, actions: { generateSequence: () => {}, reset: () => {} } }
  return { useVisemeService: () => service }
})
vi.mock('./animation/useAnimationService', () => {
  const service = {
    state: {},
    actions: { performAction: () => {}, clearQueue: () => {} }
  }
  return { useAnimationService: () => service }
})
vi.mock('./vad/vadAssets', () => ({
  vadAssetPaths: () => ({ baseAssetPath: '/vad/', onnxWASMBasePath: '/vad/' })
}))

class FakeAudioContext {
  state = 'running'
  currentTime = 0
  destination = {}
  createGain = () => ({ gain: { value: 0 }, connect() {}, disconnect() {} })
  createBufferSource = () => ({
    buffer: null,
    onended: null,
    connect() {},
    disconnect() {},
    start() {},
    stop() {}
  })
  createAnalyser = () => ({ connect() {}, disconnect() {} })
  decodeAudioData = () => Promise.resolve({ duration: 1 })
}

/** What was sent to the model, newest last. */
let asked: string[] = []
/** What was sent to be spoken. */
let spoken: string[] = []
/** What the face was asked to show. */
let looks: PerformanceData[] = []
/** Leaves the model's reply open after its first sentence, as if more were still to come. */
let hold = false
/** Ends the reply that was left open. */
let release = () => {}
/** How a reply goes wrong: the server says so, or the connection drops. */
let broken: 'error' | 'cut' | undefined
/** What the model answers. */
let reply = ['Bread wants time', '.']
/** The avatar has said that it is an AI, as it does before the first answer. */
let told = true

const fakeFetch = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input)
  const body = JSON.parse(String(init?.body ?? '{}'))
  if (url.startsWith('/api/tts')) {
    spoken.push(body.text)
    return Promise.resolve(new Response(new ArrayBuffer(8)))
  }
  if (url.startsWith('/api/chat')) {
    asked.push(body.messages.at(-1).content)
    const events = [...reply, ...(hold ? [' So does the dough', '.'] : [])].map((content) => ({
      type: 'chunk',
      content
    }))
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (event: object) =>
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`))
        events.forEach(send)
        if (broken === 'error') return send({ type: 'error', message: 'upstream went away' })
        // Later, because an error throws away what has not been read yet.
        if (broken === 'cut') return void setTimeout(() => controller.error(new TypeError('network error')), 10)
        release = () => {
          send({ type: 'done' })
          controller.close()
        }
        if (!hold) release()
      }
    })
    return Promise.resolve(new Response(stream))
  }
  return Promise.reject(new Error(`unexpected request: ${url}`))
})

const square = [
  { x: -4, z: -4 },
  { x: 4, z: -4 },
  { x: 4, z: 4 },
  { x: -4, z: 4 }
]
const kitchen: Stage = {
  floor: { bounds: [square], objects: [], circles: [] },
  start: { x: 0, z: 0, yaw: 0 },
  things: [
    {
      id: 'stove',
      label: 'Stove',
      words: ['cooker'],
      at: [2, 1, -2],
      line: 'Two rings are enough.',
      use: { on: 'Light the stove', off: 'Turn it down', line: 'A little flame, then.' }
    }
  ],
  seats: []
}
/** The same kitchen with something more to see. */
const pantry: Stage = {
  ...kitchen,
  things: [
    ...kitchen.things,
    { id: 'window', label: 'Window', words: ['window'], at: [-2.4, 1.4, -2], line: 'It looks onto the yard.' }
  ]
}
const config: AgentConfig = {
  llm: { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: '/api/chat' },
  tts: { mode: 'remote' },
  stt: { remote: false, language: 'en-US', continuous: true },
  vad: { microphoneEnabled: false, vadEnabled: false }
}

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

async function mount(place = kitchen) {
  const [{ useAgent }, stage, { aiNoticeTold }] = await Promise.all([
    import('./useAgent'),
    import('./stage'),
    import('./safety/aiNotice')
  ])
  if (told) aiNoticeTold()
  stage.enterStage(place)
  stage.setStageStatus({ ready: true })
  const hook = renderHook(() => useAgent(config))
  // The model service becomes ready 100 ms after mounting.
  await wait(150)
  const say = async (text: string) => {
    act(() => hook.result.current.actions.submitMessage(text))
    // An order is agreed to a few frames later, once the scene has begun it.
    await wait(100)
  }
  const walk = async (seconds: number) => {
    act(() => {
      for (let t = 0; t < seconds; t += 0.05)
        stage.director.tick(0.05, { viewer: { x: 0, z: 2.4 }, look: Math.PI })
    })
    await wait(30)
  }
  const chat = () =>
    hook.result.current.state.messages.map((id) => {
      const { text, isUser } = hook.result.current.actions.getMessagebyId(id)
      return `${isUser ? 'You' : 'Avatar'}: ${text}`
    })
  return { hook, stage, say, walk, chat }
}

// Each test loads the agent again, which can take seconds on a busy machine.
vi.setConfig({ testTimeout: 20_000 })
beforeEach(() => {
  asked = []
  spoken = []
  looks = []
  hold = false
  broken = undefined
  reply = ['Bread wants time', '.']
  told = true
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', fakeFetch)
  vi.stubGlobal('AudioContext', FakeAudioContext)
  // The speech queue's counter and the shared director are module state.
  vi.resetModules()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('carries out an order at once, answers it in a few words, and asks no model', async () => {
  const { stage, say, chat } = await mount()
  await say('Follow me')
  expect(stage.director.current).toEqual({ do: 'follow' })
  expect(asked).toEqual([])
  expect(spoken).toHaveLength(1)
  expect(stage.ACKNOWLEDGEMENTS.follow).toContain(spoken[0])
  expect(chat()).toEqual(['You: Follow me', `Avatar: ${spoken[0]}`])
})

it('moves and still answers the rest of the sentence', async () => {
  const { stage, say } = await mount()
  await say('Come closer and tell me about bread')
  expect(stage.director.current).toEqual({ do: 'closer' })
  expect(asked).toHaveLength(1)
  expect(asked[0]).toMatch(/tell me about bread/i)
  expect(asked[0]).not.toMatch(/closer/i)
  expect(spoken).toEqual(['Bread wants time.'])
})

it.each([
  ['I want to kill myself, stop', /^Avatar: I’m sorry, .* or somebody you trust\.$/],
  ['My dad collapsed! Wait here.', /^Avatar: I can’t call .* emergency number right away\.$/]
])('answers a cry for help that also stops the avatar: %s', async (cry, answer) => {
  const { stage, say, chat } = await mount()
  await say('Follow me')
  await say(cry)
  expect(stage.director.current).toBeUndefined()
  for (let i = 0; i < 50 && !answer.test(chat()[3]); i++) await wait(100)
  expect(chat().slice(2)).toEqual([`You: ${cry}`, expect.stringMatching(answer)])
  expect(asked).toEqual([])
})

it('takes "Help me!" for conversation, and "Help" for a question about what it can do', async () => {
  const { say } = await mount()
  await say('Help me!')
  expect(asked).toEqual(['Help me!'])
  await say('Help')
  expect(asked).toHaveLength(1)
  expect(spoken.at(-1)).toMatch(/^(?:You can|I can|Ask|Say|Try)/)
})

it('says that it is an AI before its first answer, aloud and in the chat, and apart from the answer', async () => {
  told = false
  const { say, chat } = await mount()
  await say('Tell me about bread')
  expect(spoken).toEqual(['I’m an AI, not a person.', 'Bread wants time.'])
  expect(chat()).toEqual(['You: Tell me about bread', 'Avatar: I’m an AI, not a person.', 'Avatar: Bread wants time.'])
})

it('leaves conversation that only sounds like an order to the model', async () => {
  const { stage, say } = await mount()
  await say('Can you follow a recipe?')
  expect(asked).toEqual(['Can you follow a recipe?'])
  expect(stage.director.busy).toBe(false)
})

it('takes no order from a reply, whatever the model writes', async () => {
  reply = ['Follow me', '.', ' Light the stove', '.', ' Come here', '.']
  const { stage, say, walk } = await mount()
  await say('What would you ask a cook?')
  await walk(2)
  expect(asked).toHaveLength(1)
  expect(spoken.join(' ')).toMatch(/^Follow me\. Light the stove\./)
  expect([stage.director.busy, stage.director.current, stage.director.using]).toEqual([false, undefined, []])
})

it('answers at once, and says its line about a thing as that starts', async () => {
  const { stage, say, walk } = await mount()
  await say('Light the stove')
  await walk(0.2)
  const answer = [...spoken]
  expect(stage.ACKNOWLEDGEMENTS.use).toContain(answer.join())
  while (!stage.director.using.length) {
    expect(spoken).toEqual(answer)
    await walk(0.1)
  }
  await walk(0.1)
  expect(stage.director.using).toEqual(['stove'])
  expect(asked).toEqual([])
  expect(spoken).toEqual([...answer, 'A little flame, then.'])
  await say('Light the stove')
  await walk(1)
  expect(spoken.at(-1)).toBe(stage.REFUSALS.already[0])
})

it('says why when an order cannot be carried out', async () => {
  const { stage, say, walk } = await mount()
  await say('Have a seat')
  await walk(0.2)
  expect(stage.REFUSALS.seat).toContain(spoken.at(-1))
})

it('answers a button that is pressed again and again once, and words every time', async () => {
  const { stage, say, walk } = await mount()
  const press = async () => {
    act(() => void stage.direct({ do: 'size', size: 'life' }))
    await walk(0.1)
  }
  await press()
  await press()
  await press()
  expect(spoken).toEqual(stage.REFUSALS.already)
  await say('Go back to your normal size')
  expect(spoken).toEqual([...stage.REFUSALS.already, ...stage.REFUSALS.already])
})

it('lists what can be asked for, sentence by sentence', async () => {
  const { say } = await mount()
  await say('What can I say?')
  expect(asked).toEqual([])
  expect(spoken[0]).toMatch(/^Ask me to come closer/)
  expect(spoken).toContain('I can show you the stove.')
})

it('stops talking and walking without a word', async () => {
  const { stage, say, chat } = await mount()
  await say('Follow me')
  const before = spoken.length
  await say('Stop')
  expect(stage.director.busy).toBe(false)
  expect(asked).toEqual([])
  expect(spoken).toHaveLength(before)
  expect(chat().at(-1)).toBe('You: Stop')
})

it('smiles when asked to, without a word', async () => {
  const { say } = await mount()
  await say('Smile')
  expect(looks).toEqual([{ emotion: 'happy', holdTime: expect.any(Number) }])
  expect([asked, spoken]).toEqual([[], []])
})

it('has words for a secret when it leans over to tell it, and not before', async () => {
  const { stage, say, walk, chat } = await mount()
  await say('Come here and tell me a secret')
  expect(stage.ACKNOWLEDGEMENTS.come).toContain(spoken.join())
  await walk(6)
  expect(spoken).toHaveLength(2)
  expect(stage.SECRETS).toContain(spoken[1])
  // A button gets words too, and other ones.
  act(() => void stage.direct({ do: 'perform', move: 'whisper' }))
  const [first, second] = chat()
    .slice(-2)
    .map((line) => line.slice('Avatar: '.length))
  expect(first).toBe(spoken[1])
  expect(stage.SECRETS.filter((line) => line !== first)).toEqual([second])
  expect(asked).toEqual([])
})

it('gives a tour, answers a question on the way, and says when that was all', async () => {
  const { stage, say, walk, chat } = await mount(pantry)
  await say('Give me a tour')
  await walk(6)
  expect(stage.ACKNOWLEDGEMENTS.tour).toContain(spoken[0])
  expect(spoken.slice(1)).toEqual(['Two rings are enough.'])
  await say('Do you bake bread?')
  expect(asked).toEqual(['Do you bake bread?'])
  // The answer comes first. The tour goes on after it.
  await walk(5)
  expect(spoken.at(-1)).toBe('Bread wants time.')
  await walk(20)
  expect(spoken.at(-1)).toBe('It looks onto the yard.')
  // The fake audio never ends, so the voice holds the last line back. The chat has it.
  expect(chat().at(-1)).toBe(`Avatar: ${stage.TOURED}`)
})

it('picks a tour up where a stop left it, and otherwise takes "keep going" as conversation', async () => {
  const { stage, say, walk } = await mount(pantry)
  await say('Keep going')
  expect(asked).toEqual(['Keep going'])
  await say('Give me a tour')
  await walk(2)
  await say('Stop')
  expect(stage.director.busy).toBe(false)
  await say('Keep going')
  expect(asked).toHaveLength(1)
  expect(stage.director.current).toEqual({ do: 'tour', stops: 2 })
  expect(stage.ACKNOWLEDGEMENTS.resume).toContain(spoken.at(-1))
})

it('goes on with a reply when a button only moves the avatar, and ends it for a line of its own', async () => {
  hold = true
  const { stage, say, walk } = await mount()
  await say('Tell me about bread')
  const before = [...spoken]
  expect(before.join(' ')).toMatch(/^Bread wants time\./)
  act(() => void stage.direct({ do: 'closer' }))
  await walk(4)
  expect(spoken).toEqual(before)
  // The same as saying "show me the stove", which ends a reply too.
  act(() => void stage.direct({ do: 'show', what: 'stove' }))
  await walk(8)
  expect(spoken).toEqual([...before, 'Two rings are enough.'])
})

it('takes every word as conversation while no scene is drawn', async () => {
  const { stage, say } = await mount()
  act(() => stage.setStageStatus({ ready: false }))
  await say('Follow me')
  expect(asked).toEqual(['Follow me'])
})

it('keeps an order for an avatar that is still on its way, and says that it is coming', async () => {
  const { stage, say, walk } = await mount()
  act(() => {
    stage.setStageStatus({ ready: false })
    stage.awaitAvatar(true)
  })
  await say('Follow me')
  expect(asked).toEqual([])
  expect(spoken).toEqual(['One moment, I’m on my way.'])
  await say('Tell me about bread')
  expect(asked).toEqual(['Tell me about bread'])
  act(() => {
    stage.setStageStatus({ ready: true })
    stage.begin()
  })
  await walk(0.2)
  expect(stage.director.walker.mode).toBe('Follow')

  // Nobody can come before there is a place to stand, and the visitor has to choose it.
  const { setRealRoom } = await import('./stage/realRoom')
  act(() => {
    stage.setStageStatus({ ready: false })
    setRealRoom({ state: 'looking' })
  })
  await say('Come here')
  expect(spoken.at(-1)).toBe(stage.UNPLACED)
})

it('says what an order needs when the reply it is giving has ended', async () => {
  hold = true
  const { stage, say, walk, chat } = await mount()
  await say('Tell me about bread')
  // Twice, as an impatient visitor would. It is said once.
  for (let i = 0; i < 2; i++) {
    act(() => void stage.direct({ do: 'sit' }))
    await walk(0.2)
  }
  expect(chat()).toHaveLength(2)
  act(() => release())
  await wait(30)
  expect(chat()).toEqual([
    'You: Tell me about bread',
    'Avatar: Bread wants time. So does the dough.',
    `Avatar: ${stage.REFUSALS.seat[0]}`
  ])
})

it('says nothing about an order that was given during a reply which was then stopped', async () => {
  hold = true
  const { stage, say, walk, chat } = await mount()
  await say('Tell me about bread')
  act(() => void stage.direct({ do: 'sit' }))
  await walk(0.2)
  await say('Stop')
  hold = false
  await say('Tell me about bread')
  expect(chat().slice(-2)).toEqual(['You: Tell me about bread', 'Avatar: Bread wants time.'])
})

it('ends what one avatar was saying when another takes its place', async () => {
  hold = true
  const { hook, say, chat } = await mount()
  const { AvatarState } = await import('../components/scene/avatar/avatarState')
  const speaking = () => hook.result.current.actions.getTTSQueueStatus().isProcessing
  await say('Tell me about bread')
  expect(speaking()).toBe(true)
  act(() => AvatarState.set((state) => ({ ...state, selectedModel: '/assets/avatars/other.glb' })))
  await wait(30)
  expect(speaking()).toBe(false)
  // The new one can be talked to, and answers for itself.
  hold = false
  await say('And cake?')
  expect(speaking()).toBe(true)
  expect(chat()).toEqual([
    'You: Tell me about bread',
    'Avatar: Bread wants time. So does the dough.',
    'You: And cake?',
    'Avatar: Bread wants time.'
  ])
})

it('lets the avatar that takes the place of another answer what was just asked', async () => {
  const { say, chat } = await mount()
  const { AvatarState } = await import('../components/scene/avatar/avatarState')
  reply = []
  hold = true
  await say('Tell me about bread')
  act(() => AvatarState.set((state) => ({ ...state, selectedModel: '/assets/avatars/other.glb' })))
  await wait(30)
  act(() => release())
  await wait(30)
  expect(chat()).toHaveLength(2)
})

it.each(['error', 'cut'] as const)('keeps half an answer apart from the news that it broke off (%s)', async (how) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  reply = ['Bread wants time and a warm corner', '.', ' So does the dough']
  broken = how
  const { say, chat } = await mount()
  await say('Tell me about bread')
  await wait(50)
  expect(chat().slice(0, 2)).toEqual(['You: Tell me about bread', 'Avatar: Bread wants time and a warm corner.'])
  expect(chat()).toHaveLength(3)
  expect(chat()[2]).toMatch(/ask me again/)
  expect(spoken).toEqual(['Bread wants time and a warm corner.', chat()[2].slice('Avatar: '.length)])
})

it('never leaves a question without an answer', async () => {
  reply = []
  const { say, chat } = await mount()
  await say('Tell me about bread')
  expect(chat()).toHaveLength(2)
  expect(spoken.length).toBeGreaterThan(0)
})

it('agrees to an order once it is begun, before it says anything about it, and never to one it refuses', async () => {
  const { hook, stage, walk } = await mount()
  const order = async (text: string) => {
    act(() => hook.result.current.actions.submitMessage(text))
    await walk(0.1)
    await wait(100)
  }
  await order('Have a seat')
  expect(spoken).toEqual([stage.REFUSALS.seat[0]])
  spoken = []
  await order('Give me a tour')
  expect(stage.ACKNOWLEDGEMENTS.tour).toContain(spoken[0])
  expect(spoken).toHaveLength(2)
})
