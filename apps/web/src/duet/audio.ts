import { type Character, type LineTimings, recordingOf } from '@ci-avatar/core/components/duet'

export type Part = 0 | 1
export type Cast = [Character, Character]
export type Line = { part: Part; text: string; track?: File }
type Clip = Line & { buffer: AudioBuffer; timings?: LineTimings & { revision: number } }
type Cue = Clip & { start: number; end: number }

export function readScript(text: string, files: File[]): Line[] {
  if (text.length > 16384) throw Error('The script is too long.')
  let rows
  try {
    rows = JSON.parse(text)
  } catch {
    throw Error('Choose a JSON script and its audio files together.')
  }
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 12) throw Error('Include two to twelve lines.')
  let size = 0
  const lines = rows.map((row, i): Line => {
    if (
      !row ||
      ![1, 2].includes(row.speaker) ||
      typeof row.text !== 'string' ||
      !row.text.trim() ||
      row.text.length > 240
    )
      throw Error('Check the speaker and caption on line ' + (i + 1) + '.')
    const tracks = files.filter((file) => file.name === row.audio)
    if (tracks.length !== 1 || !/\.(wav|mp3|m4a|ogg)$/i.test(tracks[0].name))
      throw Error('Choose one matching audio file for line ' + (i + 1) + '.')
    size += tracks[0].size
    if (size > 24 * 1024 * 1024) throw Error('Keep the combined audio below 24 MB.')
    return { part: row.speaker === 1 ? 0 : 1, text: row.text.trim(), track: tracks[0] }
  })
  if (lines.every((line) => line.part === lines[0].part)) throw Error('Give each presenter a line.')
  return lines
}

async function loadClip(context: AudioContext, actor: Character, line: Line, signal: AbortSignal): Promise<Clip> {
  const recording = line.track ? undefined : recordingOf(actor.id, line.text)
  let data: ArrayBuffer
  if (line.track) data = await line.track.arrayBuffer()
  else if (recording) {
    const response = await fetch(recording.url, { signal, redirect: 'error' })
    if (!response.ok) throw Error('Recording unavailable.')
    data = await response.arrayBuffer()
  } else throw Error('No matching recording.')
  signal.throwIfAborted()
  const buffer = await context.decodeAudioData(data)
  if (!Number.isFinite(buffer.duration) || buffer.duration <= 0 || buffer.duration > 30)
    throw Error('Each recording must be at most 30 seconds long.')
  return { ...line, buffer, timings: recording ? { ...recording.timings, revision: 1 } : undefined }
}

function timeline(clips: Clip[], start: number): Cue[] {
  let cursor = start
  return clips.map((clip) => {
    const end = cursor + clip.buffer.duration
    const cue = { ...clip, start: cursor, end }
    cursor = end + 0.24
    return cue
  })
}

/** Prepare every line before Play. The transcript and both faces read the same AudioContext
 * that schedules the speaker changes. A stopped take cannot end a newer one. */
export class DuetPlayer {
  // Decode every source onto the same clock. A 24 kHz capture track intermittently
  // fails to initialize the AAC encoder on the first MP4 export in Chromium on macOS.
  readonly context = new AudioContext({ sampleRate: 48000 })
  readonly mix = this.context.createGain()
  private readonly analysers = [this.context.createAnalyser(), this.context.createAnalyser()]
  private clips: Clip[] = []
  private cues: Cue[] = []
  private cancel?: () => void

  constructor() {
    this.mix.connect(this.context.destination)
    for (const node of this.analysers) node.connect(this.mix)
  }
  async prepare(lines: Line[], cast: Cast, signal: AbortSignal) {
    this.stop()
    this.clips = []
    const clips: Clip[] = []
    let duration = 0
    for (const line of lines) {
      signal.throwIfAborted()
      const clip = await loadClip(this.context, cast[line.part], line, signal)
      signal.throwIfAborted()
      duration += clip.buffer.duration
      if (duration > 120) throw Error('Keep the conversation under two minutes.')
      clips.push(clip)
    }
    this.clips = clips
  }

  get index() {
    const t = this.context.currentTime
    return this.cues.findIndex(({ start, end }) => t >= start && t < end)
  }
  get active() {
    return this.cues[this.index]?.part
  }

  speech(part: Part) {
    const current = () => {
      const cue = this.cues[this.index]
      return cue?.part === part ? cue : undefined
    }
    return {
      actions: {
        getAnalyser: () => this.analysers[part],
        getCurrentSpeechInfo: () => {
          const cue = current()
          return {
            text: cue?.text ?? '',
            duration: cue?.buffer.duration ?? 0,
            startTime: cue?.start ?? 0,
            audioContext: this.context
          }
        },
        getSpeechTimings: () => current()?.timings ?? null
      }
    }
  }

  play() {
    if (!this.clips.length || this.cancel) return Promise.resolve(false)
    return new Promise<boolean>((resolve) => {
      const sources: AudioBufferSourceNode[] = []
      const finish = (complete: boolean) => {
        if (this.cancel !== cancel) return
        this.cancel = undefined
        this.cues = []
        for (const source of sources) {
          source.onended = null
          if (!complete) source.stop()
          source.disconnect()
        }
        resolve(complete)
      }
      const cancel = () => finish(false)
      this.cancel = cancel
      void this.context
        .resume()
        .then(() => {
          if (this.cancel !== cancel) return
          this.cues = timeline(this.clips, this.context.currentTime + 0.15)
          for (const { part, buffer, start } of this.cues) {
            const source = this.context.createBufferSource()
            source.buffer = buffer
            source.connect(this.analysers[part])
            source.start(start)
            sources.push(source)
          }
          sources[sources.length - 1].onended = () => finish(true)
        })
        .catch(cancel)
    })
  }
  stop() {
    this.cancel?.()
  }
  dispose() {
    this.stop()
    this.clips = []
    void this.context.close()
  }
}
