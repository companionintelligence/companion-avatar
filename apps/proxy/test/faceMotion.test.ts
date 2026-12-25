import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { startMotion, takeMotion } from '../src/routes/faceMotion.js'
import { createApp } from '../src/server.js'

afterEach(() => vi.unstubAllEnvs())

it('is optional and refuses malformed or unsupported audio', () => {
  vi.stubEnv('APP_FACE_SOCKET', undefined)
  expect(startMotion(Buffer.alloc(4800), 24000)).toBeUndefined()
  vi.stubEnv('APP_FACE_SOCKET', '/tmp/no-motion-worker')
  for (const [bytes, rate] of [
    [4800, 16000],
    [4801, 24000],
    [0, 24000],
    [576002, 24000]
  ]) {
    expect(startMotion(Buffer.alloc(bytes), rate)).toBeUndefined()
  }
})

it.skipIf(process.platform === 'win32')('delivers only one bounded curve stream per handle', async () => {
  const root = await mkdtemp('/tmp/ci-face-')
  const path = join(root, 'face.sock')
  const pcm = Buffer.alloc(4800, 15)
  let received = Buffer.alloc(0)
  const server = createServer((socket) => {
    socket.on('data', (block) => {
      received = Buffer.concat([received, block])
      if (received.length === 4804) {
        socket.write(Buffer.alloc(52, 1))
        socket.end(Buffer.alloc(104, 2))
      }
    })
  })
  try {
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(path, resolve))
    vi.stubEnv('APP_FACE_SOCKET', path)
    const app = createApp()
    const id = startMotion(pcm, 24000)!
    const url = '/api/tts/face/' + id
    expect((await app.request(url, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(404)
    const result = await app.request(url)
    expect(result.status).toBe(200)
    expect(result.headers.get('content-length')).toBe('156')
    expect(result.headers.get('cache-control')).toBe('no-store')
    const data = Buffer.from(await result.arrayBuffer())
    expect(data.length).toBe(156)
    expect([data[0], data[155]]).toEqual([1, 2])
    expect(received.readUInt32BE()).toBe(4800)
    expect(received.subarray(4).equals(pcm)).toBe(true)
    expect(takeMotion(id)).toBeUndefined()
    expect((await app.request(url)).status).toBe(404)
  } finally {
    server.close()
    await rm(root, { recursive: true, force: true })
  }
})
