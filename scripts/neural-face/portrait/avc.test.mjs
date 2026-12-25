import { test } from 'vitest'
import assert from 'node:assert/strict'
import installAvc from './avc.cjs'
import installPlayout from './playout.cjs'

function fixture() {
  const results = { decoded: [], closed: 0, errors: 0, images: [], released: 0 }
  class VideoDecoder {
    static async isConfigSupported(config) {
      results.config = config
      return { supported: true }
    }
    constructor({ output, error }) {
      results.output = output
      results.error = error
      this.state = 'unconfigured'
    }
    configure() {
      this.state = 'configured'
    }
    decode(chunk) {
      results.decoded.push(chunk)
    }
    async flush() {}
    close() {
      this.state = 'closed'
      results.closed++
    }
  }
  const host = {
    VideoDecoder,
    EncodedVideoChunk: class {
      constructor(x) {
        Object.assign(this, x)
      }
    },
    OffscreenCanvas: class {
      getContext() {
        return { drawImage() {} }
      }
      transferToImageBitmap() {
        return { width: 384, height: 384 }
      }
    }
  }
  installAvc(host)
  const callbacks = { frame: (index) => results.images.push(index), fail: () => results.errors++ }
  const picture = (index, width = 384) => ({
    timestamp: index * 40000,
    displayWidth: width,
    displayHeight: 384,
    close() {
      results.released++
    }
  })
  return { host, results, callbacks, picture }
}
const bytes = new Uint8Array([1, 2])

test('unavailable AVC and unknown geometry preserve JPEG fallback', async () => {
  const { host } = fixture()
  assert.equal(await host.juneAvc(640), null)
  host.VideoDecoder.isConfigSupported = async () => ({ supported: false })
  assert.equal(await host.juneAvc(384), null)
  delete host.VideoDecoder
  assert.equal(await host.juneAvc(512), null)
})
test('decode deltas in order, drain delayed output and release surfaces', async () => {
  const { host, results, callbacks, picture } = fixture()
  const codec = (await host.juneAvc(384))(callbacks)
  assert.equal(results.config.codec, 'avc1.640015')
  codec.push(0, true, bytes)
  codec.push(1, false, bytes)
  assert.deepEqual(
    results.decoded.map((x) => [x.type, x.timestamp]),
    [
      ['key', 0],
      ['delta', 40000]
    ]
  )
  results.output(picture(0))
  codec.finish()
  results.output(picture(1))
  await Promise.resolve()
  assert.deepEqual(results.images, [0, 1])
  assert.equal(results.released, 2)
  assert.equal(results.closed, 1)
  assert.equal(results.errors, 0)
})
test('interrupt discards pending output and closes exactly once', async () => {
  const { host, results, callbacks, picture } = fixture()
  const codec = (await host.juneAvc(384))(callbacks)
  codec.push(0, true, bytes)
  codec.close()
  results.output(picture(0))
  results.error()
  codec.close()
  assert.equal(results.errors, 0)
  assert.equal(results.closed, 1)
  assert.equal(results.released, 1)
  assert.deepEqual(results.images, [])
})
test('missing IDR, bad timestamp, incomplete flush and unexpected size each fail once', async () => {
  for (const invalid of ['key', 'pts', 'truncated', 'size']) {
    const { host, results, callbacks, picture } = fixture()
    const codec = (await host.juneAvc(384))(callbacks)
    codec.push(0, invalid !== 'key', bytes)
    if (invalid === 'pts') results.output(picture(1))
    if (invalid === 'size') results.output(picture(0, 512))
    codec.finish()
    await Promise.resolve()
    results.error()
    assert.equal(results.errors, 1)
    assert.equal(results.closed, 1)
    assert.deepEqual(results.images, [])
  }
})

test('opt-in short start waits for the whole initial eight frame block', async () => {
  const root = {}
  installPlayout(root)
  let ready = 0
  const q = new root.JunePortraitQueue({
    frames: 22,
    fastStart: true,
    created: 0,
    now: () => 130,
    record: {},
    ready: () => ready++
  })
  for (const i of [0, 2, 1, 3, 5, 6, 7, 8]) q.push(i, { close() {} })
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(ready, 0)
  q.push(4, { close() {} })
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(ready, 1)
  q.close()
})
test('preserve future packets in compressed form and finish after credit returns', async () => {
  const { host, results, callbacks, picture } = fixture()
  let queued = 0
  const rec = {}
  const codec = (await host.juneAvc(384))({ ...callbacks, rec, backlog: () => queued })
  for (let i = 0; i < 70; i++) codec.push(i, i % 50 === 0, bytes)
  codec.finish()
  assert.equal(results.decoded.length, 16)
  for (let i = 0; i < 16; i++) {
    results.output(picture(i))
    queued++
  }
  codec.pump()
  assert.equal(results.decoded.length, 16)
  for (let i = 16; i < 70; i++) {
    queued--
    codec.pump()
    results.output(picture(i))
    queued++
  }
  await Promise.resolve()
  assert.equal(rec.peakPictures, 16)
  assert.equal(results.images.length, 70)
  assert.equal(results.closed, 1)
  assert.equal(results.errors, 0)
})
