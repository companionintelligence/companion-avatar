import { test } from 'vitest'
import assert from 'node:assert/strict'
import { timedSpeech } from './timedSpeech.mjs'
const samples = new Int16Array(12000).fill(2000, 0, 9600)
const fixture = {
  rate: 24000,
  pcm: Buffer.from(samples.buffer).toString('base64'),
  ipa: [
    [-0.025, 'b', 0.15],
    [0.125, 'I', 0.25]
  ]
}
test('preserves PCM, keeps the trimmed time origin, separates glides and closes on silence', () => {
  const { header, bytes, timings } = timedSpeech(fixture)
  assert.deepEqual(JSON.parse(header), { frames: samples.length, rate: fixture.rate, timings })
  assert.equal(header.at(-1), 10)
  assert.equal(bytes.toString('base64'), fixture.pcm)
  assert.deepEqual(timings.visemes, ['PP', 'aa', 'I', 'sil'])
  assert.deepEqual(timings.vtimes, [0, 65, 215, 400])
  assert.deepEqual(timings.vdurations, [65, 150, 185, 100])
  assert.deepEqual(timings.words, [])
})
test('rejects partial, silent and misaligned local speech', () => {
  for (const patch of [
    { pcm: 'Jg==' },
    { pcm: Buffer.alloc(24000).toString('base64') },
    { rate: 16000 },
    { ipa: [] },
    {
      ipa: [
        [0, 'p', 0.1],
        [0.04, 'a', 0.1]
      ]
    },
    { ipa: [[0, 'p', NaN]] }
  ])
    assert.throws(() => timedSpeech({ ...fixture, ...patch }))
})

test('accepts independently rounded ONNX spans and anchors each shape to its own onset', () => {
  const { timings } = timedSpeech({
    ...fixture,
    ipa: [
      [0.06657, 'j', 0.0463],
      [0.11287, 'ˈ', 0.0943],
      [0.20717, 'ɛ', 0.0863],
      [0.29337, 's', 0.1075]
    ]
  })
  assert.deepEqual(timings.visemes, ['sil', 'I', 'E', 'SS', 'sil'])
  assert.deepEqual(timings.vtimes, [0, 7, 53, 233, 400])
})
