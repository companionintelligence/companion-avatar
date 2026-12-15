import test from 'node:test'
import assert from 'node:assert/strict'
import { localApp, signIn } from './hub-demo.mjs'
const port = 5387
const origin = 'http://127.0.0.1:' + port
const hub = 'https://hub.example'
const app = localApp(hub, 'private-api-key', 'model-1', port)
const headers = { host: '127.0.0.1:5387' }
test('reject cross-site requests and DNS rebinding before fetching from Hub', async () => {
  for (const bad of [
    { origin: 'https://elsewhere.invalid' },
    { host: 'elsewhere.example' },
    { 'sec-fetch-site': 'cross-site' }
  ]) {
    assert.equal((await app.request(origin + '/config.json', { headers: { ...headers, ...bad } })).status, 403)
  }
})
test('runtime config contains only the local chat address and selected model', async () => {
  assert.deepEqual(await (await app.request(origin + '/config.json', { headers })).json(), {
    llm: { llm_provider: 'proxy', proxy_url: '/api/chat', proxy_model: 'model-1' }
  })
})
test('health follows the pool catalogue, not the mere presence of a credential', async (t) => {
  const call = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, hub + '/api/inference/pool/api/tags')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer private-api-key')
    return Response.json({ models: [{ name: 'model-1' }] })
  })
  async function check() {
    return (await app.request(origin + '/api/health', { headers })).json()
  }
  assert.equal((await check()).reachable, true)
  call.mock.mockImplementation(async () => Response.json({ models: [] }))
  assert.equal((await check()).reachable, false)
})
test('the pool bridge exposes no administrative route or generic relay', async () => {
  const res = await app.request(origin + '/pool/api/pull', { headers, method: 'POST' })
  assert.equal(res.status, 404)
})
test('reject a Hub with no matching Portal registration before asking for credentials', async (t) => {
  const probe = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ portalUrl: 'https://other.invalid', deviceId: 'other' })
  )
  await assert.rejects(() => signIn(hub), /matching Portal/)
  assert.equal(probe.mock.calls.length, 1)
})
