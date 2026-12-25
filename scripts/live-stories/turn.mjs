import http from 'node:http'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

export const stories = JSON.parse(readFileSync(new URL('../../apps/web/src/live/stories.json', import.meta.url)))
export const model = process.env.AVATAR_QWEN_MODEL || 'qwen4:35b-a3b'
if (!/^qwen4:35b-a3b(?:-[a-z0-9-]+)?$/.test(model)) throw Error('Expected a Qwen4 35B A3B tag')
const roles = {
  room: 'Discuss everyday questions or Companion. Ground product answers in these facts. Hub runs without a Core on compatible hardware, including a supported Mac with Docker. Memory can search imported records for past decisions. Agents can draft a brief from permitted sources and cite the original. You cannot see, access or send private data. Never claim an action or invent pricing.',
  supper:
    'Stay on cooking and clarify ambiguous transcriptions. Cook with what the visitor has. Give a practical technique and explain why when asked. Assume ingredients are available only if mentioned. For fried rice, use cooked rice and explain when to lift the eggs out.',
  wheels:
    'Roleplay a helpful bike mechanic. The sixty dollar service covers only gears and brakes. The ninety dollar tune-up adds only wheel truing. Promise no extra work, safety checks or guarantees. Ask what the competing offer covers before comparing. Use spoken prices.',
  moon: 'Explain simply. Parallax facts: nearby posts change direction rapidly relative to a moving observer. The moon is vastly farther than mountains. A drive barely changes the angle to the moon, so it appears to follow. The car does not move the moon.',
  vinyl:
    'You write record shop invitations. Ask about the first customer experience only if missing. Once given, write just the invitation with the supplied hours and activity. Picking a record means choosing the music to play. Never imply a giveaway, discount, free item or posted message.'
}

// Holds for every role. An answer is cut off at 82 tokens (pool), so the longer one has a limit too.
const care =
  ' You are an AI. Never claim to be human. If the visitor talks about suicide or self-harm, leave the role aside and answer calmly and with care, in up to 45 words. Point them to a crisis line: nine eight eight, by call or text, in the US and Canada, or find a helpline dot com anywhere else. If somebody is in danger right now, leave the role aside too and tell them to call their local emergency number at once.'

// Give the recognizer a bounded topic hint, never raw private history
// or an action that could accidentally trigger a walk.
export function speechVocabulary(story, history) {
  const last = history.at(-1)
  if (story.id !== 'supper' || !last) return
  if (/\b(pasta|spaghetti|linguine|fettuccine|ravioli|rigatoni|penne)\b/i.test(last.join(' '))) {
    const extras = ['butter', 'lemon'].filter((term) => last.join(' ').toLowerCase().includes(term))
    return ['pasta', 'sauce', ...extras].join(', ')
  }
}

export function messages(story, history, text) {
  if (
    !story ||
    !Object.hasOwn(roles, story.id) ||
    !Array.isArray(history) ||
    history.length > 4 ||
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 500
  )
    throw Error('Invalid conversation')
  const context = history.flatMap((pair) => {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      pair.some((v) => typeof v !== 'string' || !v.trim() || v.length > 600)
    )
      throw Error('Invalid turn')
    return [
      { role: 'user', content: pair[0] },
      { role: 'assistant', content: pair[1] }
    ]
  })
  const instruction =
    story.id === 'room'
      ? 'You are June. ' +
        roles.room +
        ' Answer the visitor directly. Start with a meaningful sentence of three or four words, then one practical detail. Speak up to eighteen words. No fillers or formatting.'
      : 'You are ' +
        story.name +
        ', a ' +
        story.role +
        '. ' +
        roles[story.id] +
        ' Answer in natural spoken English. Use at most 24 words in total. Give one concrete answer. Open with a short answer of three to five words. End it with a period. Add one short detail only if needed. No lists, filler or speaker labels.'
  return [{ role: 'system', content: instruction + care }, ...context, { role: 'user', content: text.trim() }]
}

// Send a complete, meaningful phrase to the synthesizer while the model is still decoding.
export function partition(buffer, done = false, first = false) {
  const phrases = []
  buffer = buffer.replace(/[*#`_]/g, '').replace(/\s+/g, ' ')
  while (buffer.trim()) {
    const boundary = /[.?!;:](?=\s)|,\s(?=\S)/g
    let end = 0,
      m
    while ((m = boundary.exec(buffer))) {
      const a = buffer.slice(0, m.index)
      // A short lead-in can reach speech while the rest is still decoding.
      // Avoid tiny fragments and keep subsequent clauses together.
      const shortLead = first && !phrases.length && a.trim().length >= 16
      if ((m[0].includes(',') || m[0] === ':') && a.trim().split(/\s+/).length < (shortLead ? 3 : 5)) continue
      if (/\b(Mr|Ms|Dr|Mrs|St|e\.g|i\.e)$/i.test(a)) continue
      end = m.index + 1
      break
    }
    // Split a long opening at a natural pause, without waiting for the second clause.
    if (!end && first && !phrases.length && buffer.length > 28) {
      const split =
        /^(.{21,60}?)\s+(?:before|because|while|when|with|and|so|but|that|as|then|if|for|to|from|which|or|including|without)\s/i.exec(
          buffer
        )
      if (split) end = split[1].length
      else if (buffer.length >= 70) end = buffer.lastIndexOf(' ', 49)
      if (end < 1) end = 0
    }
    if (!end && buffer.length > 104) end = buffer.lastIndexOf(' ', 103) > 20 ? buffer.lastIndexOf(' ', 103) : 103
    if (!end && !done) break
    if (!end) end = buffer.length
    const sentence = buffer.slice(0, end).trim()
    if (/[\p{L}\p{N}]/u.test(sentence)) phrases.push(sentence)
    buffer = buffer.slice(end).trimStart()
  }
  return { phrases, rest: buffer.trim() ? buffer : '' }
}

export async function* rows(body) {
  let buffer = ''
  const decoder = new TextDecoder()
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    if (buffer.length > 65536) throw Error('Oversize response')
    const complete = buffer.split('\n')
    buffer = complete.pop()
    for (const line of complete) if (line.trim()) yield JSON.parse(line)
  }
  buffer += decoder.decode()
  if (buffer.trim()) yield JSON.parse(buffer)
}

class OtherNode extends Error {}

export function verifyRoute(meta, expected) {
  if (
    !meta ||
    meta.status !== 200 ||
    !meta.id ||
    !meta.backend ||
    !meta.served ||
    meta.served === 'unknown' ||
    meta.reported !== model
  )
    throw Error('Pool placement unavailable')
  if (expected && meta.served !== expected) throw new OtherNode('Wrong serving node')
}

// Only the generic readiness probe may retry. Never replay a visitor's question.
export async function prepare(story, expected, signal, request = pool, wait = delay) {
  const seed = messages(story, [], 'Respond with only the word ready.')
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    const session = randomUUID()
    try {
      for await (const _ of clauses(request({ session, messages: seed }, signal), expected)) {
        // Readiness must complete on the requested host. No voice or history.
      }
      return session
    } catch (error) {
      if (!(error instanceof OtherNode) || attempt >= 2) throw error
      await wait(800 * (attempt + 1), undefined, { signal })
    }
  }
}

export async function* pool(input, signal) {
  const {
    AVATAR_POOL_SOCKET: socketPath,
    AVATAR_HUB: hub,
    AVATAR_KEY_FILE: file,
    AVATAR_CONTEXT_TIER: tier
  } = process.env
  if (socketPath) {
    const res = await new Promise((resolve, reject) => {
      const request = http.request(
        { socketPath, path: '/ask', method: 'POST', signal, headers: { 'Content-Type': 'application/json' } },
        resolve
      )
      request.on('error', reject)
      request.end(JSON.stringify({ ...input, model, tier }))
    })
    if (res.statusCode !== 200) {
      res.resume()
      throw Error('Hub rejected session')
    }
    yield* rows(res)
    return
  }
  if (!hub || !file || new URL(hub).protocol !== 'https:') throw Error('Set a server-side Hub and key file')
  const key = readFileSync(file, 'utf8').trim()
  const requested = tier ? model + '@ctx-' + tier : model
  const res = await fetch(new URL('/api/inference/pool/api/chat', hub), {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + key,
      'X-Hub-Pool-Session': input.session
    },
    body: JSON.stringify({
      model: requested,
      messages: input.messages,
      stream: true,
      think: false,
      options: { temperature: 0.25, num_predict: 82 }
    })
  })
  const h = (k) => res.headers.get('x-hub-pool-' + k)
  const served = h('served-by')
  yield {
    meta: {
      served: served === 'local' ? new URL(hub).hostname.split('.')[0] : served?.split('.')[0],
      backend: h('backend'),
      requested,
      reported: h('model'),
      status: res.status,
      id: h('request-id')
    }
  }
  if (!res.ok || !res.body) throw Error('Hub unavailable')
  yield* rows(res.body)
}

export async function* clauses(stream, expected) {
  let verified = false,
    buffer = '',
    ended = false,
    hasText = false
  for await (const row of stream) {
    if (row.meta && !verified) {
      verifyRoute(row.meta, expected)
      verified = true
      yield { meta: row.meta }
      continue
    }
    if (!verified || ended || row.model !== model || row.error || row.done_reason === 'length')
      throw Error('Invalid or truncated model reply')
    buffer += row.message?.content || ''
    const { phrases, rest } = partition(buffer, row.done, !hasText)
    for (const text of phrases) {
      hasText = true
      yield { text }
    }
    buffer = rest
    ended = !!row.done
  }
  if (!ended || !hasText) throw Error('Incomplete model reply')
}
