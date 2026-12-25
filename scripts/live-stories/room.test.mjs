import { test } from 'vitest'
import assert from 'node:assert/strict'
import { messages, stories, clauses, model } from './turn.mjs'
import { nativeRoom, room, primeRoom } from './room.mjs'
const headers = { 'x-companion-room': '1' }
test('Reject browser, missing and forwarded room requests on the loopback voice gateway', () => {
  assert.equal(nativeRoom(headers, null), true)
  for (const bad of [
    {},
    ...['origin', 'referer', 'sec-fetch-site', 'forwarded', 'x-forwarded-for', 'authorization'].map((k) => ({
      ...headers,
      [k]: 'unexpected'
    }))
  ]) {
    assert.equal(nativeRoom(bad, null), false)
  }
})
test('Require a separate gateway pass when a reverse proxy is in use', () => {
  const secret = 'a'.repeat(48)
  assert.equal(nativeRoom(headers, secret), false)
  assert.equal(nativeRoom({ ...headers, authorization: 'Bearer ' + 'x'.repeat(48) }, secret), false)
  assert.equal(nativeRoom({ ...headers, authorization: 'Bearer ' + secret }, secret), true)
  assert.equal(nativeRoom({ ...headers, origin: 'null', authorization: 'Bearer ' + secret }, secret), false)
})
test('Keep the native guide separate from browser stories and carry over previous turns', () => {
  assert.ok(!stories.some((s) => s.id === room.id))
  const context = messages(room, [['Where is Hub installed?', 'On your computer.']], 'Can I reuse mine?')
  assert.deepEqual(
    context.map((c) => c.role),
    ['system', 'user', 'assistant', 'user']
  )
  assert.match(context[0].content, /June/)
  assert.equal(context[2].content, 'On your computer.')
  assert.equal(context[3].content, 'Can I reuse mine?')
})
test('Reject an alternate host before emitting any native speech', async () => {
  const meta = { served: 'core-5', backend: 'ollama', id: 'test', reported: model, status: 200 }
  const rows = [{ meta }, { model, message: { content: 'Wrong host.' }, done: true }]
  await assert.rejects(clauses(rows, 'beta-max').next(), /Wrong serving node/)
})

test('Cold room preparation shares one verified session only once', async () => {
  let clock = 0
  const gateway = primeRoom(
    async () => 'first',
    () => clock
  )
  assert.equal(await gateway.pending, true)
  clock = 14_999
  assert.equal(gateway.take(), 'first')
  assert.equal(gateway.take(), undefined)
  const expired = primeRoom(
    async () => 'second',
    () => clock
  )
  await expired.pending
  clock += 15_000
  assert.equal(expired.take(), undefined)
})
test('A failed room preparation forces a fresh placement check', async () => {
  const gateway = primeRoom(async () => {
    throw Error('wrong host')
  })
  assert.equal(await gateway.pending, false)
  assert.equal(gateway.take(), undefined)
})
