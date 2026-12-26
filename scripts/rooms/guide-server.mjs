#!/usr/bin/env node
/** Loopback companion for a private simulation. No client ever receives pool credentials. */
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { guideModel, makeGuide, spoken, inference } from './guide.mjs'

const port = Number(process.env.AVATAR_MUSEUM_PORT || 53967)
const host = '127.0.0.1:' + port
const origin = 'http://' + host
const dist = fileURLToPath(new URL('../../apps/web/dist', import.meta.url))
const { rooms } = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const turn = makeGuide(rooms)
const voice = 'bf_emma'
const worker = spawn(
  process.env.AVATAR_TTS_PYTHON || 'python3',
  [fileURLToPath(new URL('../live-stories/speech.py', import.meta.url)), 'tts'],
  { stdio: ['pipe', 'pipe', 'inherit'] }
)
worker.on('error', () => process.exit(1))
worker.on('exit', () => process.exit(1))
process.on('exit', () => worker.kill())
const result = createInterface({ input: worker.stdout })[Symbol.asyncIterator]()
if (!JSON.parse((await result.next()).value).ready) throw Error('No local voice')
let pending = Promise.resolve()
function speak(text, signal) {
  if (typeof text !== 'string' || !text.trim() || text.length > 320) throw RangeError('Unsupported utterance')
  const current = pending.then(async () => {
    signal.throwIfAborted()
    worker.stdin.write(JSON.stringify({ voice, text }) + '\n')
    const output = JSON.parse((await result.next()).value)
    signal.throwIfAborted()
    return spoken(output)
  })
  pending = current.catch(() => {})
  return current
}

const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
}
function givenRoom(ref) {
  if (!ref) return
  const link = new URL(ref)
  if (link.origin !== origin) return
  const env = link.searchParams.get('env')
  return (
    rooms.find((r) => [r.id, r.id.slice(7)].includes(env))?.id || (env === 'museum' ? rooms[0].id : undefined)
  )
}

const server = createServer(async (req, res) => {
  const finish = (status, body) => {
    if (!res.destroyed && !res.headersSent) {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
  }
  const controller = new AbortController()
  res.on('close', () => controller.abort())
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(35000)])
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'same-origin')
  try {
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers.forwarded ||
      req.headers['x-forwarded-for']
    )
      return finish(403, {})
    const path = new URL(req.url, origin).pathname
    if (req.method === 'GET') {
      if (path === '/config.json') {
        const room = givenRoom(req.headers.referer)
        return finish(
          200,
          room
            ? {
                llm: { llm_provider: 'proxy', proxy_url: '/api/chat', proxy_model: guideModel },
                tts: { mode: 'headtts', voice, recordings: false }
              }
            : {}
        )
      }
      if (path === '/api/health') {
        if (req.headers['sec-fetch-site'] !== 'same-origin' || !givenRoom(req.headers.referer))
          return finish(403, {})
        await inference([{ role: 'user', content: 'Reply with just ready.' }], randomUUID(), signal)
        return finish(200, { reachable: true, status: 'ok' })
      }
      if (path === '/health') return finish(200, { speech: 'ready', expected: guideModel })
      const file = resolve(dist, path === '/' ? 'index.html' : decodeURIComponent(path.slice(1)))
      if (!file.startsWith(dist + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile())
        return finish(404, {})
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' })
      if (path === '/')
        return res.end(
          readFileSync(file, 'utf8').replace('</head>', '<meta name="avatar-live-museum"></head>')
        )
      return createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res)
    }
    if (req.method !== 'POST' || !/^application\/json(;|$)/i.test(req.headers['content-type'] || ''))
      return finish(400, {})
    const native = path === '/museum'
    if (
      native
        ? req.headers.origin || req.headers['sec-fetch-site'] || req.headers.referer
        : req.headers.origin !== origin
    )
      return finish(403, {})
    const chunks = []
    let length = 0
    for await (const buf of req) {
      if ((length += buf.length) > 65536) return finish(413, {})
      chunks.push(buf)
    }
    const input = JSON.parse(Buffer.concat(chunks))
    if (!input || typeof input !== 'object') return finish(400, {})
    if (path === '/api/tts/timed') return finish(200, await speak(input.text, signal))
    const room = native ? input.room : givenRoom(req.headers.referer)
    if (!native && (!room || path !== '/api/chat')) return finish(404, {})
    const last = input.messages?.at?.(-1)
    const question = native ? input.question : last?.role === 'user' ? last.content : null
    const session = native ? input.session : input.sessionId
    const reply = await turn({ room, session, question }, signal)
    // The local safety message should reach the screen immediately, even with a busy speech worker.
    if (native && !reply.live && reply.served === 'local-safety') return finish(200, reply)
    if (!native) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'X-Museum-Source': reply.served,
        'X-Museum-Model': reply.model,
        'X-Museum-Connection': reply.connection || 'safety'
      })
      res.end(
        'data: ' + JSON.stringify({ type: 'chunk', content: reply.answer }) + '\n\ndata: {"type":"done"}\n\n'
      )
    } else {
      const start = Date.now()
      const wav = await speak(reply.answer, signal)
      reply.speechMs = Date.now() - start
      finish(200, { ...reply, ...wav })
    }
    if (!reply.live) return
    const { answer: _answer, ...audit } = reply
    console.log(JSON.stringify({ at: new Date(), room, native, ...audit }))
  } catch (e) {
    console.error('Turn unavailable', e.name)
    finish(e instanceof RangeError || e instanceof SyntaxError ? 400 : 503, {
      error: 'No verified tour reply'
    })
  }
})
server.listen(port, '127.0.0.1', () => console.log('Museum guide listening on ' + origin + '/?env=museum'))
