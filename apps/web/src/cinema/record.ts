// A tap on the studio mix captures only the presenters. No microphone or display permissions.
const formats = [
  'video/mp4;codecs=avc1.42001f,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
]

export function videoFormat(container?: 'mp4' | 'webm') {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return
  return formats.find(
    (format) => (!container || format.startsWith('video/' + container)) && MediaRecorder.isTypeSupported(format)
  )
}

export async function resumeForCapture(context: BaseAudioContext, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!(context instanceof AudioContext)) throw Error('Real-time audio required')
  if (context.state === 'running') return
  let timer: number | undefined
  let cancel: () => void = () => {}
  const stopped = new Promise<never>((_, reject) => {
    cancel = () => reject(Error('Export cancelled'))
    signal.addEventListener('abort', cancel, { once: true })
    timer = window.setTimeout(() => reject(Error('Audio unavailable')), 8000)
  })
  try {
    await Promise.race([context.resume(), stopped])
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
}

export interface Recording {
  result: Promise<Blob | null>
  finish: (save: boolean) => void
}

export function recordScene(canvas: HTMLCanvasElement, mix: GainNode, format: string): Recording {
  if (!canvas.width || !canvas.height || mix.context.state === 'closed') throw Error('Stage unavailable')
  const video = canvas.captureStream(format.startsWith('video/webm') ? 24 : 30)
  let output: MediaStreamAudioDestinationNode | undefined
  let recorder: MediaRecorder
  const release = () => {
    if (output) {
      mix.disconnect(output)
      output.stream.getTracks().forEach((track) => track.stop())
    }
    video.getTracks().forEach((track) => track.stop())
  }
  try {
    const context = mix.context
    if (!(context instanceof AudioContext)) throw Error('Real-time audio required')
    output = context.createMediaStreamDestination()
    mix.connect(output)
    const tracks = [...video.getVideoTracks(), ...output.stream.getAudioTracks()]
    if (
      video.getVideoTracks().length !== 1 ||
      tracks.length !== 2 ||
      tracks.some((track) => track.readyState !== 'live')
    )
      throw Error('Missing media track')
    recorder = new MediaRecorder(new MediaStream(tracks), {
      mimeType: format,
      videoBitsPerSecond: 8_000_000,
      audioBitsPerSecond: 160_000
    })
  } catch (error) {
    release()
    throw error
  }

  const chunks: Blob[] = []
  let requested = false
  let save = false
  let bytes = 0
  let failed = false
  let tail: number | undefined
  const stop = (keep: boolean) => {
    if (requested) return
    requested = true
    window.clearTimeout(tail)
    save = keep
    if (recorder.state !== 'inactive') recorder.stop()
  }
  const finish = (keep: boolean) => {
    if (!keep) return stop(false)
    // Source.onended fires before the last samples reach the capture destination
    // and AAC encoder. Give them time to drain. Cancellation still wins here.
    if (!requested && tail === undefined) tail = window.setTimeout(() => stop(true), 350)
  }
  const result = new Promise<Blob | null>((resolve, reject) => {
    const fail = () => {
      failed = true
      finish(false)
    }
    // An unexpected track loss must not turn an interrupted export into a completed film.
    for (const track of recorder.stream.getTracks()) track.onended = fail
    recorder.onerror = fail
    recorder.ondataavailable = (event) => {
      if (!event.data.size || failed) return
      bytes += event.data.size
      if (bytes > 256 * 1024 * 1024) return fail()
      chunks.push(event.data)
    }
    const timer = window.setTimeout(fail, 180_000)
    const cleanup = () => {
      window.clearTimeout(timer)
      window.clearTimeout(tail)
      for (const track of recorder.stream.getTracks()) track.onended = null
      release()
    }
    recorder.onstop = () => {
      cleanup()
      if (failed || !requested || (save && !bytes)) return reject(Error('Incomplete recording'))
      resolve(save ? new Blob(chunks, { type: (chunks[0]?.type || recorder.mimeType || format).split(';')[0] }) : null)
    }
    try {
      recorder.start(750)
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
  return { result, finish }
}
