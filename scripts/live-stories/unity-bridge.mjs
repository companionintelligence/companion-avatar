/** Single-user, loopback-only Ollama protocol adapter for Unity QA.
 * The Hub credential is held by a separate process on a private socket.
 * No browser requests, safety model substitutions, media, tools or LAN listener.
 */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { pool, clauses, model } from './turn.mjs'

export function unityPrompt(path, data) {
  if (!data || data.model !== model || data.stream !== false || data.images || data.tools)
    throw Error('Unsupported request')
  const chat = path === '/api/chat'
  if (!chat && path !== '/api/generate') throw Error('Unsupported route')
  const input = chat
    ? data.messages
    : [
        { role: 'system', content: data.system || '' },
        { role: 'user', content: data.prompt }
      ]
  if (!Array.isArray(input) || input.length > 14) throw Error('Invalid history')
  if ((chat && input.length === 0) || (!chat && data.prompt === '')) return []
  if (
    !input.length ||
    input.length % 2 ||
    input.some(
      (m, i) =>
        m?.role !== (i === 0 ? 'system' : i % 2 ? 'user' : 'assistant') ||
        typeof m.content !== 'string' ||
        (!m.content.trim() && i !== 0) ||
        m.images ||
        m.tool_calls
    )
  )
    throw Error('Invalid messages')
  const messages = input.map(({ role, content }) => ({ role, content }))
  messages[0].content += ' Answer in plain spoken English in 24 words or fewer.'
  if (Buffer.byteLength(JSON.stringify(messages)) > 8000) throw Error('History too long')
  return messages
}

export function unityBridge(request = pool, port = 5198) {
  const session = randomUUID()
  let busy = false
  const server = createServer(async (req, res) => {
    const currentPort = port || server.address()?.port
    const allowed = new Set(['127.0.0.1:' + currentPort, 'localhost:' + currentPort])
    const send = (status, body) => {
      if (res.destroyed) return
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      })
      res.end(JSON.stringify(body))
    }
    if (
      !allowed.has(req.headers.host) ||
      req.headers.origin ||
      req.headers['sec-fetch-site'] ||
      req.headers.referer
    )
      return send(403, { error: 'Native loopback only' })
    if (req.method === 'GET' && req.url === '/api/tags') return send(200, { models: [{ name: model, model }] })
    if (req.method !== 'POST' || !['/api/generate', '/api/chat'].includes(req.url))
      return send(404, { error: 'Unsupported path' })
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json')
      return send(415, { error: 'Expected JSON' })
    if (busy) return send(429, { error: 'Session busy' })
    busy = true
    const ctrl = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) ctrl.abort()
    })
    let status = 400
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 18000) return send(413, { error: 'Prompt too long' })
      }
      const data = JSON.parse(raw)
      if (data?.model !== model) return send(404, { error: 'Only the configured Qwen4 model is available' })
      const messages = unityPrompt(req.url, data)
      status = 503
      const probe = messages.length === 0
      if (probe)
        messages.push({ role: 'system', content: 'Reply in one word.' }, { role: 'user', content: 'Say ready.' })
      const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(35000)])
      let text = '',
        route
      for await (const item of clauses(request({ session, messages }, signal), 'beta-max')) {
        if (item.meta) route = item.meta
        else text += (text ? ' ' : '') + item.text
      }
      if (!route || !text.trim()) throw Error('No answer')
      const content = probe ? '' : text
      const payload = req.url === '/api/chat' ? { message: { role: 'assistant', content } } : { response: content }
      console.log(
        JSON.stringify({
          type: probe ? 'warm' : 'answer',
          route: route.served,
          model,
          id: route.id,
          chars: content.length
        })
      )
      send(200, { model, ...payload, done: true, done_reason: probe ? 'load' : 'stop' })
    } catch {
      send(status, {
        error: status === 400 ? 'Unsupported Unity message' : 'Verified beta-max response unavailable'
      })
    } finally {
      busy = false
    }
  })
  return server
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.AVATAR_POOL_SOCKET) throw Error('A private inference session is required')
  const server = unityBridge()
  server.requestTimeout = 40000
  server.listen(5198, '127.0.0.1', () => console.log('Unity QA ready on loopback 5198'))
}
