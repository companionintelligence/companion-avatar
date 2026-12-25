import { randomBytes } from 'node:crypto'
import { createConnection } from 'node:net'
import { isAbsolute } from 'node:path'
import { ReadableStream } from 'node:stream/web'

// One transient capability per utterance. Only approved, post-trim TTS PCM
// reaches the local worker. Failure must never stall or change audio playback.
type Track = { stream: ReadableStream<Uint8Array>; size: number; expiry: NodeJS.Timeout }
const tracks = new Map<string, Track>()

export function startMotion(pcm: Buffer, rate: number): string | undefined {
  const path = process.env.APP_FACE_SOCKET
  if (
    !path ||
    !isAbsolute(path) ||
    rate !== 24000 ||
    pcm.length < 4800 ||
    pcm.length > 576000 ||
    pcm.length % 2 ||
    tracks.size >= 4
  )
    return
  const id = randomBytes(16).toString('hex')
  const size = Math.ceil(pcm.length / 1600) * 52
  const socket = createConnection({ path })
  const expiry = setTimeout(() => {
    tracks.delete(id)
    socket.destroy()
  }, 15_000)
  expiry.unref()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let remaining = size
      let stopped = false
      socket.setTimeout(1800, () => socket.destroy())
      socket.on('error', () => socket.destroy())
      socket.on('data', (chunk: Buffer) => {
        if (stopped || chunk.length > remaining) {
          socket.destroy()
          return
        }
        remaining -= chunk.length
        controller.enqueue(chunk)
        if (!remaining) {
          stopped = true
          controller.close()
          socket.destroy()
        }
      })
      socket.on('close', () => {
        if (remaining) {
          tracks.delete(id)
          clearTimeout(expiry)
          controller.error(new Error('Motion unavailable'))
        }
      })
      socket.once('connect', () => {
        const header = Buffer.alloc(4)
        header.writeUInt32BE(pcm.length)
        socket.write(header)
        socket.write(pcm)
      })
    },
    cancel() {
      socket.destroy()
    }
  })
  tracks.set(id, { stream, size, expiry })
  return id
}

export function takeMotion(id: string) {
  const job = tracks.get(id)
  if (!job) return
  tracks.delete(id)
  clearTimeout(job.expiry)
  return job
}
