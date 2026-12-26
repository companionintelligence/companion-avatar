import { expect, test, vi } from 'vitest'
import { serializeInference, makeGuide, validateReply, guideModel, spoken } from './guide.mjs'

const result = {
  choices: [{ finish_reason: 'stop', message: { content: 'The job read cards.' } }],
  route: { request_id: 'test', status: 200, served: 'beta-max', done: true, model: guideModel },
  model: guideModel
}
const rooms = ['1960s', '1980s'].map((era, i) => ({
  id: 'museum-' + era,
  label: era,
  things: [{ name: i ? 'Amiga 500' : 'IBM 1402', line: 'Example' }],
  guide: { setting: 'Gallery', topics: [] }
}))
const request = { room: 'museum-1960s', session: 'unity-trial', question: 'Which machine reads the cards?' }
const signal = new AbortController().signal

test('reject other nodes, wrong models, missing evidence, partial output and hidden reasoning', () => {
  expect(validateReply(result)).toMatchObject({ served: 'beta-max', live: true, model: guideModel })
  for (const overrides of [
    { served: 'somewhere-else' },
    { request_id: '' },
    { status: 429 },
    { model: 'other' },
    { done: false }
  ]) {
    expect(() => validateReply({ ...result, route: { ...result.route, ...overrides } })).toThrow()
  }
  for (const overrides of [
    { finish_reason: 'length' },
    { message: { content: '<think>test</think>Answer' } },
    { message: { content: '' } }
  ]) {
    expect(() => validateReply({ ...result, choices: [{ ...result.choices[0], ...overrides }] })).toThrow()
  }
})

test('only approved rooms and a bounded question reach the worker', async () => {
  const ask = vi.fn()
  const run = makeGuide(rooms, ask)
  for (const input of [
    { room: 'studio' },
    { session: '' },
    { question: '' },
    { question: 'x'.repeat(501) }
  ]) {
    await expect(run({ ...request, ...input }, signal)).rejects.toThrow(RangeError)
  }
  const out = await run({ ...request, question: 'I am going to kill myself' }, signal)
  expect(out).toMatchObject({ live: false, served: 'local-safety' })
  expect(out.answer).toBeTruthy()
  expect(ask).not.toHaveBeenCalled()
})

test('memory follows one visitor in one room and expires after 15 minutes', async () => {
  let time = 12345
  const ask = vi.fn(async () => validateReply(result))
  const run = makeGuide(rooms, ask, () => time)
  for (let i = 0; i < 7; i++) await run({ ...request, question: 'Question ' + i }, signal)
  const last = ask.mock.calls.at(-1)[0]
  expect(last).toHaveLength(10)
  expect(last[0].content).toContain('IBM 1402')
  expect(last[1]).toEqual({ role: 'user', content: 'Question 2' })
  expect(last[2].role).toBe('assistant')
  await run({ ...request, room: 'museum-1980s' }, signal)
  expect(ask.mock.calls.at(-1)[0][0].content).toContain('Amiga 500')
  await run({ ...request, session: 'other' }, signal)
  time += 901000
  await run(request, signal)
  for (const [messages] of ask.mock.calls.slice(-3)) expect(messages).toHaveLength(2)
})

test('a cancelled or parallel turn never leaks into the conversation', async () => {
  const ask = vi.fn(async () => validateReply(result))
  const run = makeGuide(rooms, ask)
  const controller = new AbortController()
  const pending = run(request, controller.signal)
  const duplicate = run(request, signal)
  controller.abort()
  await expect(pending).rejects.toThrow()
  await expect(duplicate).rejects.toThrow()
  await run(request, signal)
  expect(ask.mock.calls[1][0]).toHaveLength(2)
})
test('native WAV and browser visemes end on the same audio clock', () => {
  const pcm = Buffer.alloc(48000).toString('base64')
  const { audio, timings } = spoken({
    pcm,
    rate: 24000,
    ipa: [
      [0.02, 'a', 0.35],
      [0.37, 'm', 0.4]
    ]
  })
  const data = Buffer.from(audio, 'base64')
  expect(data.toString('ascii', 0, 4)).toBe('RIFF')
  expect(data.readUInt32LE(24)).toBe(24000)
  expect(data.readUInt32LE(40)).toBe(data.length - 44)
  expect(timings.visemes).toContain('PP')
  expect(timings.vtimes.at(-1) + timings.vdurations.at(-1)).toBe(1000)
})

test('two simulators share one inference slot and can cancel while queued', async () => {
  const events = []
  const ask = serializeInference(async (_, id) => {
    events.push('start ' + id)
    await Promise.resolve()
    events.push('end ' + id)
    if (id === 'A') throw Error('Slot unavailable')
    return id
  })
  const cancel = new AbortController()
  const a = ask([], 'A', signal)
  const b = ask([], 'B', cancel.signal)
  const c = ask([], 'C', signal)
  cancel.abort()
  const results = await Promise.allSettled([a, b, c])
  expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected', 'fulfilled'])
  expect(events).toEqual(['start A', 'end A', 'start C', 'end C'])
})
