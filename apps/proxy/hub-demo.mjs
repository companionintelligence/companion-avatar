// One interactive, loopback-only Hub session. No Portal or inference key enters the client.
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { createApp } from './src/server.ts'

const portal = 'https://hub.ci.computer'
const client = 'companion-hub-client'
const pool = '/api/inference/pool'

async function request(url, token, data, method = data ? 'POST' : 'GET') {
  const response = await fetch(url, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(data && { 'Content-Type': 'application/json' })
    },
    body: data && JSON.stringify(data)
  })
  if (method === 'DELETE' && response.status === 204) return
  const json = await response.json().catch(() => null)
  if (response.ok && json) return json
  if (url.endsWith('/device/token') && ['authorization_pending', 'slow_down'].includes(json?.error)) return json
  throw new Error(new URL(url).pathname + ' returned HTTP ' + response.status)
}

export async function signIn(hub, expectedEmail) {
  const config = await request(hub + '/api/auth/portal/desktop-config')
  if (!config.deviceId || config.portalUrl !== portal) throw new Error('Hub has no matching Portal registration')
  const start = await request(portal + '/api/auth/device/code', null, {
    client_id: client,
    scope: 'openid profile email',
    device_name: 'Companion Avatar',
    device_platform: process.platform
  })
  if (!start.device_code || !start.user_code || !start.verification_uri) throw new Error('Missing sign-in details')
  console.log(start.verification_uri_complete || start.verification_uri, start.user_code)
  const end = Date.now() + start.expires_in * 1000
  let pause = Math.max(5, start.interval || 5)
  while (Date.now() < end) {
    await sleep(pause * 1000)
    const grant = await request(portal + '/api/auth/device/token', null, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: client,
      device_code: start.device_code
    })
    if (grant.error === 'slow_down') pause += 5
    if (!grant.access_token) continue
    const token = grant.access_token
    if (expectedEmail) {
      const profile = await request(portal + '/api/auth/oauth2/userinfo', token)
      if (profile.email?.toLowerCase() !== expectedEmail.toLowerCase())
        throw new Error('Wrong account. No Hub key requested.')
      console.log('Requested account verified')
    }
    const { hubs } = await request(portal + '/api/users/me/hubs', token)
    const selected = hubs.find(
      (h) =>
        h.deviceId === config.deviceId &&
        ((h.url && new URL(h.url).origin === hub) ||
          (h.tailnetName && 'https://' + h.tailnetName.replace(/\.$/, '') === hub))
    )
    if (!selected) throw new Error('Choose an address registered for this account’s Hub')
    const ticket = await request(
      portal + '/api/users/me/hubs/' + encodeURIComponent(selected.deviceId) + '/token',
      token,
      {}
    )
    if (!ticket.access_token) throw new Error('Missing Hub grant')
    const session = await request(hub + '/api/pool-access/key', ticket.access_token, {
      clientName: 'Avatar ' + randomUUID()
    })
    if (!session.apiKey) throw new Error('Missing pool key')
    return session.apiKey
  }
  throw new Error('Sign-in expired')
}

export function localApp(hub, key, model, port) {
  const app = new Hono()
  const local = '127.0.0.1:' + port
  app.use('*', async (c, next) => {
    const origin = c.req.header('Origin')
    if (
      c.req.header('Host') !== local ||
      (origin && origin !== 'http://' + local) ||
      c.req.header('Sec-Fetch-Site') === 'cross-site'
    )
      return c.text('Local only', 403)
    await next()
  })
  app.get('/config.json', (c) => {
    c.header('Cache-Control', 'no-store')
    return c.json({
      llm: {
        llm_provider: 'proxy',
        proxy_url: '/api/chat',
        proxy_model: model
      }
    })
  })
  // Only chat on the web proxy. Native clients use a small Ollama/OpenAI allowlist.
  const web = createApp()
  app.get('/api/health', async (c) => {
    const result = await request(hub + pool + '/api/tags', key).catch(() => null)
    const reachable = result?.models?.some((m) => m.name === model) === true
    return c.json({
      status: reachable ? 'ok' : 'degraded',
      upstream: 'openai',
      model,
      reachable,
      detail: reachable ? 'Hub pool lists the selected model' : 'Hub model unavailable',
      memory: { configured: false, reachable: false },
      tts: { upstream: 'browser', reachable: false }
    })
  })
  app.post('/api/chat', (c) => web.fetch(c.req.raw))
  for (const path of ['/api/chat', '/api/generate', '/api/tags', '/v1/chat/completions', '/v1/models']) {
    const method = ['/api/tags', '/v1/models'].includes(path) ? 'GET' : 'POST'
    app.on(method, '/pool' + path, async (c) => {
      if (method === 'POST' && !c.req.header('Content-Type')?.startsWith('application/json'))
        return c.text('Expected JSON', 415)
      const upstream = await fetch(hub + pool + path, {
        method,
        redirect: 'error',
        signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(120000)]),
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json'
        },
        body: method === 'POST' ? await c.req.text() : undefined
      })
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
          'Cache-Control': 'no-store'
        }
      })
    })
  }
  app.get('*', serveStatic({ root: '../web/dist' }))
  return app
}

async function run() {
  const hub = new URL(process.argv[2])
  if (hub.protocol !== 'https:' || hub.username || hub.password || hub.pathname !== '/' || hub.search || hub.hash)
    throw new Error('Supply an HTTPS Hub origin')
  if (!existsSync('../web/dist/index.html')) throw new Error('Build the web app first')
  const key = await signIn(hub.origin, process.env.AVATAR_EXPECT_ACCOUNT)
  let server
  let stop
  const done = new Promise((resolve) => {
    stop = resolve
  })
  const timeout = setTimeout(stop, 60 * 60 * 1000)
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  try {
    const base = hub.origin + pool
    const { models } = await request(base + '/api/tags', key)
    const names = models.map((m) => m.name)
    const model = process.argv[3] || names.find((n) => /^(gemma3|qwen2.5|llama3.2):[134]b$/.test(n))
    if (!model || !names.includes(model))
      throw new Error('Specify a pool chat model. Available: ' + names.slice(0, 40).join(', '))
    Object.assign(process.env, {
      APP_UPSTREAM: 'openai',
      APP_OPENAI_URL: base + '/v1',
      APP_OPENAI_MODEL: model,
      APP_OPENAI_API_KEY: key,
      APP_ALLOWED_ORIGINS: '',
      APP_ALLOW_NATIVE_APPS: 'false'
    })
    const port = 5387
    const app = localApp(hub.origin, key, model, port)
    server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port }, () => {
      console.log('Pool model', model, 'http://127.0.0.1:5387/?env=retrofutura')
    })
    server.on('error', stop)
    const error = await done
    if (error instanceof Error) throw error
  } finally {
    clearTimeout(timeout)
    server?.close()
    server?.closeAllConnections()
    await request(hub.origin + '/api/pool-access/key', key, null, 'DELETE')
    console.log('Session key revoked')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
