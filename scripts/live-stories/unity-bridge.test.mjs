import { test, expect } from 'vitest'
import { once } from 'node:events'
import { unityPrompt, unityBridge } from './unity-bridge.mjs'
import { model } from './turn.mjs'

const payload = { model, stream: false, system: 'You are June.', prompt: 'Name a satellite.' }
test('allow Unity role history, exclude tools, substitutions, images and invalid role order', () => {
  const messages = [
    { role: 'system', content: 'You are June.' },
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello.' },
    { role: 'user', content: 'How are you?' }
  ]
  expect(unityPrompt('/api/chat', { model, stream: false, messages }).slice(1)).toEqual(messages.slice(1))
  expect(messages[0].content).toBe('You are June.')
  expect(unityPrompt('/api/generate', payload).at(-1).content).toBe(payload.prompt)
  expect(unityPrompt('/api/generate', { ...payload, prompt: '' })).toEqual([])
  for (const extra of [{ model: 'guardian' }, { stream: true }, { images: ['x'] }, { tools: [] }, { prompt: 3 }])
    expect(() => unityPrompt('/api/generate', { ...payload, ...extra })).toThrow()
  expect(() => unityPrompt('/api/chat', { ...payload, messages: messages.slice(0, 3) })).toThrow()
})
test('the Unity loopback listener rejects browsers and misplaced answers', async () => {
  let served = 'peer',
    calls = 0
  async function* fake() {
    calls++
    yield { meta: { status: 200, id: 'test', served, backend: 'ollama', reported: model } }
    yield { model, done: true, message: { content: 'The Moon.' } }
  }
  const server = unityBridge(fake, 0)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const base = 'http://127.0.0.1:' + server.address().port
    const ask = (headers = {}, body = payload) =>
      fetch(base + '/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body)
      })
    expect((await ask({ Origin: 'http://localhost' })).status).toBe(403)
    expect((await ask({}, { ...payload, model: 'guardian' })).status).toBe(404)
    expect(calls).toBe(0)
    expect((await ask()).status).toBe(503)
    served = 'beta-max'
    expect(await (await ask()).json()).toMatchObject({ model, done: true, response: 'The Moon.' })
    expect(calls).toBe(2)
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
