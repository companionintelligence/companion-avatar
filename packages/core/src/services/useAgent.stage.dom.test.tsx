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
    actions: { performAction: () => {}, clearQueue: () => {}, setPersonality: () => {} }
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
/** What the model answers. */
let reply = ['Bread wants time', '.']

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
        if (hold) return
        send({ type: 'done' })
        controller.close()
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
  const [{ useAgent }, stage] = await Promise.all([import('./useAgent'), import('./stage')])
  stage.enterStage(place)
  stage.setStageStatus({ ready: true })
  const hook = renderHook(() => useAgent(config))
  // The model service becomes ready 100 ms after mounting.
  await wait(150)
  const say = async (text: string) => {
    act(() => hook.result.current.actions.submitMessage(text))
    await wait(30)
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
  reply = ['Bread wants time', '.']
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

it('leaves conversation that only sounds like an order to the model', async () => {
  const { stage, say } = await mount()
  await say('Can you follow a recipe?')
  expect(asked).toEqual(['Can you follow a recipe?'])
  expect(stage.director.busy).toBe(false)
})

it('takes no order from a reply, whatever the model writes', async () => {
  reply = ['Follow me', '.', ' Light the stove', '.', ' Come here', '.']
  const { stage, say, walk } = await mount()
  await say('What should I say to you?')
  await walk(2)
  expect(asked).toHaveLength(1)
  expect(spoken.join(' ')).toMatch(/^Follow me\. Light the stove\./)
  expect([stage.director.busy, stage.director.current, stage.director.using]).toEqual([false, undefined, []])
})

it('says what a thing is started with, and nothing more', async () => {
  const { stage, say, walk } = await mount()
  await say('Light the stove')
  await walk(12)
  expect(stage.director.using).toEqual(['stove'])
  expect(asked).toEqual([])
  expect(spoken).toEqual(['A little flame, then.'])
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
