// Optional WebCodecs adapter for the 25 Hz, zero-lookahead portrait worker.
// Install before flash.cjs. No model, session credentials or microphone access.
module.exports = function installAvc(root = globalThis) {
  root.juneAvc = async (side) => {
    if (!root.VideoDecoder || !root.EncodedVideoChunk || ![384, 512].includes(side)) return null
    // The worker's x264 SPS is High profile, Level 2.1 at 384 and 3.0 at 512.
    // Omit description so the decoder expects inline Annex B SPS and PPS.
    const config = {
      codec: side === 384 ? 'avc1.640015' : 'avc1.64001e',
      codedHeight: side,
      codedWidth: side,
      optimizeForLatency: true
    }
    if (!(await root.VideoDecoder.isConfigSupported(config)).supported) return null

    return ({ frame, fail, backlog = () => 0, rec = {} }) => {
      let closed = false
      let input = 0
      let output = 0
      let received = 0
      let buffered = 0
      let done = false
      let flushing = false
      const pending = []
      const close = () => {
        closed = true
        pending.length = 0
        if (decoder && decoder.state !== 'closed') decoder.close()
      }
      const error = () => {
        if (closed) return
        close()
        fail()
      }
      // Copy each decoded surface to the queue, then release the decoder's
      // finite surface pool immediately, even while waiting for voice startup.
      const surface = new root.OffscreenCanvas(side, side)
      const ctx = surface.getContext('2d', { alpha: false })
      if (!ctx) throw Error('No portrait surface')
      const decoder = new root.VideoDecoder({
        error,
        output(picture) {
          try {
            if (closed) return
            if (
              picture.displayWidth !== side ||
              picture.displayHeight !== side ||
              picture.timestamp !== output * 40000 ||
              output >= input
            )
              return error()
            ctx.drawImage(picture, 0, 0)
            frame(output++, surface.transferToImageBitmap())
          } catch {
            error()
          } finally {
            picture.close()
          }
        }
      })
      try {
        decoder.configure(config)
      } catch (cause) {
        close()
        throw cause
      }
      // A fast GPU can get many seconds ahead. Retain future data as
      // compressed access units, with at most 16 decoded or in-flight frames.
      function pump() {
        if (closed || flushing) return
        try {
          while (pending.length && input - output + backlog() < 16) {
            const { key, bytes } = pending.shift()
            buffered -= bytes.byteLength
            const timestamp = input++ * 40000
            decoder.decode(
              new root.EncodedVideoChunk({
                type: key ? 'key' : 'delta',
                timestamp,
                duration: 40000,
                data: bytes
              })
            )
          }
          rec.peakPictures = Math.max(rec.peakPictures || 0, input - output + backlog())
          if (done && !pending.length) {
            flushing = true
            decoder.flush().then(() => {
              if (output !== input) error()
              else close()
            }, error)
          }
        } catch {
          error()
        }
      }
      return {
        push(index, key, bytes) {
          if (closed) return
          if (
            done ||
            index !== received ||
            typeof key !== 'boolean' ||
            (!index && !key) ||
            !bytes.byteLength ||
            bytes.byteLength > 1048576 ||
            buffered + bytes.byteLength > 12 * 1024 * 1024
          ) {
            return error()
          }
          // Decode all references, even when a late picture will be discarded.
          received++
          pending.push({ key, bytes })
          buffered += bytes.byteLength
          rec.peakCompressedBytes = Math.max(rec.peakCompressedBytes || 0, buffered)
          pump()
        },
        finish() {
          done = true
          pump()
        },
        pump,
        close
      }
    }
  }
}
