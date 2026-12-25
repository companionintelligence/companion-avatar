import { test } from 'vitest'
import assert from 'node:assert/strict'
import { stories, messages, model, partition, clauses, rows, prepare, speechVocabulary } from './turn.mjs'
import { room } from './room.mjs'

const meta = { served: 'beta-max', status: 200, id: 'trial', reported: model, backend: 'ollama' }
const reply = { model, done: true, message: { content: 'What are you cooking?' } }
test('A misplaced readiness probe uses a fresh session and never includes visitor dialogue', async () => {
  const ids = []
  const request = ({ session, messages }) => {
    ids.push(session)
    assert.equal(messages.length, 2)
    assert.equal(messages[1].content, 'Respond with only the word ready.')
    return [{ meta: { ...meta, served: ids.length === 1 ? 'peer' : meta.served } }, reply]
  }
  const chosen = await prepare(stories[2], meta.served, new AbortController().signal, request, async () => {})
  assert.equal(new Set(ids).size, 2)
  assert.equal(chosen, ids[1])
})
test('Preparation is bounded, abortable and never retries a wrong model', async () => {
  const ctrl = new AbortController()
  for (const [change, count] of [
    [{ served: 'peer' }, 3],
    [{ reported: 'other' }, 1]
  ]) {
    let n = 0
    const request = () => {
      n++
      return [{ meta: { ...meta, ...change } }, reply]
    }
    await assert.rejects(prepare(stories[0], meta.served, ctrl.signal, request, async () => {}))
    assert.equal(n, count)
  }
  ctrl.abort()
  await assert.rejects(prepare(stories[0], meta.served, ctrl.signal), { name: 'AbortError' })
})
const read = async (src) => {
  const result = []
  for await (const item of src) result.push(item)
  return result
}

test('Four distinct roles, voices, rigs and scenes', () => {
  for (const f of ['code', 'id', 'name', 'voice', 'role']) assert.equal(new Set(stories.map((s) => s[f])).size, 4)
  for (const s of stories) assert.ok(messages(s, [], 'Question')[0].content.includes(s.name))
})
test('No role claims to be human, and each points to a crisis line and to the emergency number', () => {
  for (const s of [...stories, room]) {
    const [{ content }] = messages(s, [], 'Question')
    assert.match(content, /You are an AI\. Never claim to be human\./)
    assert.match(content, /suicide or self-harm.* crisis line: nine eight eight.* find a helpline dot com/)
    assert.match(content, /in danger right now, .*tell them to call their local emergency number at once/)
  }
})
test('Only completed pairs enter the next request, in order', () => {
  const msg = messages(stories[0], [['What can I make?', 'Try a stir-fry.']], 'What goes first?')
  assert.deepEqual(
    msg.map((m) => m.role),
    ['system', 'user', 'assistant', 'user']
  )
  assert.equal(msg.at(-2).content, 'Try a stir-fry.')
  assert.throws(() => messages(stories[0], [['oops']], 'foo'))
  assert.throws(() => messages(stories[0], [], ' '))
  assert.throws(() => messages(stories[0], Array(7).fill(['a', 'b']), 'foo'))
})
test('Split UTF-8 and NDJSON boundaries without losing text', async () => {
  const data = Buffer.from('{"q":"we’re"}\n{"x":1}')
  assert.deepEqual(await read(rows(Array.from(data, (n) => Buffer.from([n])))), [{ q: 'we’re' }, { x: 1 }])
})
test('Keep fractional prices, wait for a boundary, pronounce the trailing sentence', () => {
  assert.deepEqual(partition('It costs 19.95 today. Try it'), {
    phrases: ['It costs 19.95 today.'],
    rest: 'Try it'
  })
  assert.deepEqual(partition('**Try** it!', true).phrases, ['Try it!'])
})
test('Deliver a complete phrase before the answer is finished', async () => {
  const stream = clauses(
    [
      { meta },
      { model, message: { content: 'Look up. Can' } },
      { model, message: { content: ' you see it?' }, done: true }
    ],
    'beta-max'
  )
  assert.deepEqual(await read(stream), [{ meta }, { text: 'Look up.' }, { text: 'Can you see it?' }])
})
test('Never accept an unverified speaker, other host or incomplete response', async () => {
  for (const m of [{ served: 'peer' }, { id: null }, { reported: 'other' }, { backend: null }, { status: 503 }])
    await assert.rejects(read(clauses([{ meta: { ...meta, ...m } }, reply], 'beta-max')))
  for (const data of [
    [reply],
    [{ meta }],
    [{ meta }, { ...reply, done: false }],
    [{ meta }, { ...reply, done_reason: 'length' }],
    [{ meta }, { ...reply, model: 'other' }]
  ])
    await assert.rejects(read(clauses(data, 'beta-max')))
})
test('Release the first clause early while preserving all spoken words', () => {
  const sentence = 'The moon is very far away so the direction barely changes.'
  let rest = ''
  const phrases = []
  for (const c of sentence) {
    const split = partition(rest + c, false, phrases.length === 0)
    phrases.push(...split.phrases)
    rest = split.rest
  }
  assert.deepEqual(phrases, ['The moon is very far away'])
  assert.equal([...phrases, ...partition(rest, true).phrases].join(' '), sentence)
})

test('Speak a meaningful short opener without waiting for the whole response', () => {
  const text = "It's an optical illusion, because your brain compares sizes"
  assert.deepEqual(partition(text, false, true), {
    phrases: ["It's an optical illusion,"],
    rest: 'because your brain compares sizes'
  })
  for (const start of ['Yes, of course', 'At noon, come in', 'It costs 19.95 today,']) {
    assert.deepEqual(partition(start, false, true), { phrases: [], rest: start })
  }
  assert.deepEqual(partition(text), { phrases: [], rest: text })
})

test('Speech vocabulary stays local to the latest recipe and excludes visitor text', () => {
  const meal = { id: 'supper' }
  const context = [['Walk right. Can you help with my pasta?', 'Sure.']]
  assert.equal(speechVocabulary(meal, []), undefined)
  assert.equal(speechVocabulary({ id: 'wheels' }, context), undefined)
  assert.equal(speechVocabulary(meal, context), 'pasta, sauce')
  assert.equal(speechVocabulary(meal, [['Pasta', 'Lemon butter pasta']]), 'pasta, sauce, butter, lemon')
  assert.equal(speechVocabulary(meal, [...context, ['Now rice', 'Got it.']]), undefined)
})
