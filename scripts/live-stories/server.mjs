/** Single-user, loopback-only Companion Avatar server. No browser access to the account key. */
import { nativeRoom, room, primeRoom } from './room.mjs'
import { createServer } from 'node:http'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, extname, sep } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { visitorTurn } from './motion.mjs'
import { clauses, pool, prepare, stories, messages, model, speechVocabulary } from './turn.mjs'

const root = resolve(fileURLToPath(new URL('../../apps/web/dist', import.meta.url)))
const port = Number(process.env.AVATAR_PORT || 5179),
  origin = 'http://127.0.0.1:' + port
const roomEnabled = process.env.AVATAR_ROOM === '1'
const roomSecret =
  roomEnabled && process.env.AVATAR_ROOM_TOKEN_FILE
    ? readFileSync(process.env.AVATAR_ROOM_TOKEN_FILE, 'utf8').trim()
    : null
const media = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json'
}
const expected = process.env.AVATAR_EXPECTED_NODE
const walkOnly = process.env.AVATAR_WALK_ONLY === '1'
if (!walkOnly && !process.env.AVATAR_POOL_SOCKET && !(process.env.AVATAR_KEY_FILE && process.env.AVATAR_HUB))
  throw Error('A Hub connection is required')
if (
  roomEnabled &&
  (expected !== 'beta-max' || walkOnly || (roomSecret !== null && !/^[a-zA-Z0-9_-]{32,128}$/.test(roomSecret)))
)
  throw Error('Check room configuration')
function worker(kind) {
  const child = spawn(
    process.env['AVATAR_' + kind.toUpperCase() + '_PYTHON'] || 'python3',
    [fileURLToPath(new URL('./speech.py', import.meta.url)), kind],
    { stdio: ['pipe', 'pipe', 'inherit'] }
  )
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  child.on('error', () => {
    console.error('Speech process unavailable', kind)
    process.exit(1)
  })
  child.on('exit', () => {
    console.error('Speech worker stopped', kind)
    process.exit(1)
  })
  child.stdin.on('error', () => child.kill())
  process.on('exit', () => child.kill())
  let pending = lines.next().then((x) => {
    if (!JSON.parse(x.value).ready) throw Error('Speech startup')
  })
  return {
    ready: pending,
    call(obj, signal) {
      const run = pending.then(async () => {
        signal.throwIfAborted()
        child.stdin.write(JSON.stringify(obj) + '\n')
        const row = JSON.parse((await lines.next()).value)
        if (row.error) throw Error('Speech failed')
        return row
      })
      pending = run.catch(() => {})
      return run
    }
  }
}
const asr = worker('asr'),
  tts = walkOnly ? undefined : worker('tts')
const warmRoom = roomEnabled ? primeRoom(() => prepare(room, expected, AbortSignal.timeout(30_000))) : undefined
const active = new Map()
let state = 'warming'
const fresh = () => ({ session: randomUUID(), history: [], busy: false })
async function chat(input, res, signal) {
  const ts = performance.now(),
    elapsed = () => Math.round(performance.now() - ts)
  const story = input.id === 'room' && roomEnabled ? room : stories.find((x) => x.id === input.id)
  if (
    !story ||
    (walkOnly && (input.walk !== 'only' || input.prepare)) ||
    !/^[-0-9a-f]{36}$/.test(input.session) ||
    (!input.prepare && Boolean(input.pcm) === Boolean(input.text))
  )
    throw Error('Invalid input')
  const chatId = story.id + input.session
  for (const [k, s] of active) if (!s.busy && s.expires < Date.now()) active.delete(k)
  if (active.size >= 20 && !active.has(chatId)) throw Error('Session limit')
  const turn = active.get(chatId) ?? fresh()
  if (turn.busy) throw Error('Busy')
  active.set(chatId, turn)
  turn.busy = true
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' })
  const emit = (e) => {
    signal.throwIfAborted()
    res.write(JSON.stringify({ ...e, elapsed: elapsed() }) + '\n')
  }
  let error = 'No speech detected. Try speaking again or type a message.'
  try {
    if (input.prepare === true) {
      error = 'Waiting for the requested Hub route.'
      if (turn.history.length) throw Error('Cannot prepare a conversation in progress')
      const [session] = await Promise.all([
        warmRoom?.take() ?? prepare(story, expected, signal),
        asr.call({ prepare: true }, signal)
      ])
      turn.session = session
      emit({ ready: true })
      return
    }
    const rawQuery = input.pcm
      ? (await asr.call({ pcm: input.pcm, vocabulary: speechVocabulary(story, turn.history) }, signal)).text
      : input.text
    const query =
      story.id === 'wheels' && input.pcm
        ? rawQuery.replace(/\bgears and breaks\b/gi, 'gears and brakes')
        : rawQuery
    const { motion, question } = visitorTurn(story, query, input.walk)
    if (motion) emit({ query, motion })
    if (input.walk === 'only' || (motion && !question)) {
      // The page looks at the words itself, for its card with the crisis line.
      if (!motion) emit({ query, error: 'Try “follow me”, “walk left” or “stay here”.' })
      else emit({ done: true, local: true })
      return
    }
    const messageList = messages(story, turn.history, question)
    if (!motion) emit({ query })
    error = 'The requested Hub route is unavailable. Please try again.'
    const stream = pool({ session: turn.session, messages: messageList }, signal)
    const reply = []
    for await (const data of clauses(stream, expected)) {
      if (data.meta) {
        emit({ route: data.meta })
        continue
      }
      if (reply.join(' ').length + data.text.length > 550) throw Error('Long answer')
      error = 'Voice synthesis failed. Retry the question.'
      const speech = await tts.call({ text: data.text, voice: story.voice }, signal)
      if (story === room) delete speech.ipa
      emit({ speech, text: data.text, voice: story.voice })
      reply.push(data.text)
      error = 'The Hub reply was interrupted. Please retry.'
    }
    signal.throwIfAborted()
    turn.history = [...turn.history, [question, reply.join(' ')]].slice(-4)
    emit({ done: true })
  } catch {
    if (!signal.aborted) emit({ error })
  } finally {
    turn.busy = false
    turn.expires = Date.now() + 15 * 60 * 1000
    res.end()
  }
}

const server = createServer(async (req, res) => {
  const deny = (status) => {
    res.writeHead(status)
    res.end()
  }
  if (req.headers.host !== new URL(origin).host) return deny(403)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; connect-src 'self' blob: data:"
  )
  try {
    const path = new URL(req.url, origin).pathname
    if (path === '/api/stories/health' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify(walkOnly ? { state, mode: 'walk-only' } : { state, model, expected }))
    }
    const native = roomEnabled && path === '/api/room/turn'
    if (req.method === 'POST' && (native || path === '/api/stories/turn')) {
      const allowed = native ? nativeRoom(req.headers, roomSecret) : !roomEnabled && req.headers.origin === origin
      if (!allowed || req.headers['content-type'] !== 'application/json') return deny(403)
      if (state !== 'ready') return deny(503)
      const ctrl = new AbortController()
      res.on('close', () => {
        if (!res.writableEnded) ctrl.abort()
      })
      let raw = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        raw += part
        if (raw.length > 870000) return deny(413)
      }
      const input = JSON.parse(raw)
      if (native) {
        if (input.walk || input.id || (input.prepare && (input.pcm || input.text))) return deny(400)
        input.id = 'room'
      }
      await chat(input, res, AbortSignal.any([ctrl.signal, AbortSignal.timeout(35000)]))
      return
    }
    if (roomEnabled) return deny(404)
    if (req.method !== 'GET' && req.method !== 'HEAD') return deny(405)
    const target = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    if (!target.startsWith(root + sep) || !statSync(target, { throwIfNoEntry: false })?.isFile()) return deny(404)
    res.setHeader('Content-Type', media[extname(target)] || 'application/octet-stream')
    if (path === '/' || path === '/index.html')
      return res.end(
        readFileSync(target, 'utf8').replace(
          '<head>',
          walkOnly
            ? '<head><meta name="avatar-walk-only" content="enabled">'
            : '<head><meta name="avatar-live-stories" content="enabled">'
        )
      )
    createReadStream(target)
      .on('error', () => res.destroy())
      .pipe(res)
  } catch {
    if (!res.headersSent) deny(400)
    else res.end()
  }
})
server.listen(port, '127.0.0.1')
await once(server, 'listening')
console.log('Starting speech workers', origin)
const [, , verified] = await Promise.all([asr.ready, tts?.ready, warmRoom?.pending])
if (roomEnabled) {
  console.log(verified ? 'Room route verified' : 'Checking placement on connect')
} else if (!walkOnly) {
  // An unrelated prompt exercises the actual requested route before enabling the microphone.
  try {
    const seed = [
      { role: 'system', content: 'Answer in one word.' },
      { role: 'user', content: 'What shape is a coin?' }
    ]
    for await (const _ of clauses(
      pool({ session: randomUUID(), messages: seed }, AbortSignal.timeout(30000)),
      expected
    )) {
      /* Drain the warm-up without playing or saving it. */
    }
    console.log('Pool warm-up verified')
  } catch {
    console.warn('Placement pending. Every real turn will require its own verified route.')
  }
}
state = 'ready'
console.log(
  'Speech ready',
  origin + (roomEnabled ? '/api/room/turn' : walkOnly ? '/?walk=moon' : '/?story=supper')
)
