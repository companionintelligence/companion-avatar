import { afterEach, expect, test, vi } from 'vitest'
import { LiveSession, packets } from './session'

afterEach(() => vi.unstubAllGlobals())

test('Decode browser captions across split UTF-8 packets and a missing final newline', async () => {
  const bytes = new TextEncoder().encode('{"query":"What’s for dinner?"}\n{"done":true}')
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    }
  })
  const parsed = []
  for await (const packet of packets(stream)) parsed.push(packet)
  expect(parsed).toEqual([{ query: 'What’s for dinner?' }, { done: true }])
})

const route = { route: { served: 'host', reported: 'qwen4:35b-a3b', id: 'test' } }
const speech = { text: 'Hello', voice: 'one', speech: { rate: 24000, pcm: 'AAAAAA==', ipa: [] } }
function browser(parts: object[], movement?: 'mixed' | 'only') {
  const source = { connect: vi.fn(), start: vi.fn(), disconnect: vi.fn(), stop: vi.fn() }
  const events = {
    movement: movement ? { mode: movement, apply: vi.fn() } : undefined,
    state: vi.fn(),
    error: vi.fn(),
    route: vi.fn(),
    caption: vi.fn()
  }
  class Context {
    currentTime = 0
    resume = vi.fn()
    close = vi.fn()
    createBuffer = () => ({ getChannelData: () => new Float32Array(2), duration: 1 })
    createBufferSource = () => source
  }
  vi.stubGlobal('AudioContext', Context)
  const response = new Response(parts.map((p) => JSON.stringify(p)).join('\n'))
  const mock = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(response))
  vi.stubGlobal('fetch', mock)
  const session = new LiveSession({ id: 'supper', name: 'Maya', voice: 'one' }, events)
  session.ask('Hello')
  return { source, events, session, mock }
}

test('Stopping playback clears the active mouth pose and stops the stream', async () => {
  const { session, events, source, mock } = browser([route, speech, { done: true }])
  await vi.waitFor(() => expect(source.start).toHaveBeenCalledTimes(1))
  expect(session.frame().line?.text).toBe('Hello')
  session.stop()
  expect(mock.mock.calls[0][1].signal?.aborted).toBe(true)
  expect(source.stop).toHaveBeenCalledTimes(1)
  expect(session.frame().line).toBeUndefined()
  expect(events.state).toHaveBeenLastCalledWith('Ready')
  expect(events.error).toHaveBeenLastCalledWith('')
  session.dispose()
})

test.each([
  { name: 'missing placement', parts: [speech] },
  { name: 'wrong voice', parts: [route, { ...speech, voice: 'other' }] }
])('Reject speech before playback for $name', async ({ parts }) => {
  const { events, session, source } = browser([...parts, { done: true }])
  await vi.waitFor(() => expect(events.error).toHaveBeenLastCalledWith(expect.stringContaining('Connection lost')))
  expect(source.start).not.toHaveBeenCalled()
  expect(session.frame().line).toBeUndefined()
  session.dispose()
})

test('A local command completes without opening playback or requiring a Hub route', async () => {
  const { session, source, mock, events } = browser(
    [
      { query: 'Stay here', motion: 'Stay' },
      { local: true, done: true }
    ],
    'only'
  )
  await vi.waitFor(() => expect(events.movement?.apply).toHaveBeenCalledWith('Stay'))
  expect(events.state).toHaveBeenLastCalledWith('Ready')
  expect(events.error).toHaveBeenLastCalledWith('')
  expect(JSON.parse(String(mock.mock.calls[0][1].body)).walk).toBe('only')
  expect(source.start).not.toHaveBeenCalled()
  session.dispose()
})
test('Dispatch the command once before playing verified speech', async () => {
  const { session, source, events } = browser(
    [{ query: 'Follow me and say hello', motion: 'Follow' }, route, speech, { done: true }],
    'mixed'
  )
  await vi.waitFor(() => expect(source.start).toHaveBeenCalledOnce())
  expect(events.movement?.apply).toHaveBeenCalledBefore(source.start)
  expect(events.movement?.apply).toHaveBeenCalledExactlyOnceWith('Follow')
  session.dispose()
})
test.each([
  { input: [route, { ...speech, motion: 'Stay' }] },
  { input: [{ motion: 'Follow' }] },
  { input: [{ query: 'Move', motion: 'Exit' }] },
  { input: [{ local: true, done: true }] }
])('Reject late, incomplete and out-of-scope motion packets', async ({ input }) => {
  const { session, events } = browser(input, 'mixed')
  await vi.waitFor(() => expect(events.error).toHaveBeenLastCalledWith(expect.stringContaining('Connection lost')))
  expect(events.movement?.apply).not.toHaveBeenCalled()
  session.dispose()
})

test('A manual Stay supersedes a pending voice move without suppressing the spoken reply', async () => {
  const { session, source, events } = browser(
    [{ query: 'Follow me and say hello', motion: 'Follow' }, route, speech, { done: true }],
    'mixed'
  )
  session.supersedeMovement()
  await vi.waitFor(() => expect(source.start).toHaveBeenCalledOnce())
  expect(events.movement?.apply).not.toHaveBeenCalled()
  expect(events.error).toHaveBeenLastCalledWith('')
  session.dispose()
})

test('A late Move receipt can finish silently after an explicit floor selection', async () => {
  const { session, source, events } = browser(
    [
      { query: 'Walk around', motion: 'Explore' },
      { done: true, local: true }
    ],
    'only'
  )
  session.supersedeMovement()
  await vi.waitFor(() => expect(events.state).toHaveBeenLastCalledWith('Ready'))
  expect(events.movement?.apply).not.toHaveBeenCalled()
  expect(source.start).not.toHaveBeenCalled()
  expect(events.error).toHaveBeenLastCalledWith('')
  session.dispose()
})
