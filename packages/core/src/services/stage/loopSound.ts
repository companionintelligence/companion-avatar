import { getAudioGraph, resumeAudioGraph } from '../tts/audioGraph'

/**
 * A sound that goes round for as long as something is on. An encoder adds silence at both ends of a file, which would
 * be heard as a gap each time round, so the file holds its loop and half a second more: playback goes round `loop`
 * seconds from a tenth of a second in.
 */
export interface LoopSound {
  src: string
  /** Seconds in one turn of the loop. */
  loop: number
  /** 1 when left out. */
  volume?: number
}

export interface Playing {
  /** Louder or quieter than its own volume, from 0 to 1. */
  level: (share: number) => void
  stop: () => void
}

const start = 0.1

/**
 * Play a loop from a place in the world, until it is stopped. Silent where there is no audio, and while the page is
 * hidden: a stove that nobody can see, or turn off, is not to be heard behind another page.
 */
export function playLoop(
  { src, loop, volume = 1 }: LoopSound,
  at: { x: number; y: number; z: number }
): Playing {
  const graph = getAudioGraph()
  if (!graph) return { level: () => {}, stop: () => {} }
  const { context } = graph
  void resumeAudioGraph()
  const gain = context.createGain()
  gain.gain.value = 0
  const panner = context.createPanner()
  panner.panningModel = 'HRTF'
  panner.distanceModel = 'inverse'
  panner.refDistance = 1.2
  panner.rolloffFactor = 0.8
  panner.positionX.value = at.x
  panner.positionY.value = at.y
  panner.positionZ.value = at.z
  gain.connect(panner).connect(context.destination)

  let share = 1
  let source: AudioBufferSourceNode | undefined
  let stopped = false
  const level = (next: number, seconds = 0.25) => {
    share = next
    const heard = document.hidden ? 0 : share
    if (source) gain.gain.setTargetAtTime(volume * heard, context.currentTime, seconds)
  }
  const seen = () => level(share)
  document.addEventListener('visibilitychange', seen)
  fetch(src)
    .then((response) => {
      if (!response.ok) throw new Error(`${src} answered ${response.status}`)
      return response.arrayBuffer()
    })
    .then((bytes) => context.decodeAudioData(bytes))
    .then((buffer) => {
      if (stopped) return
      source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.loopStart = start
      source.loopEnd = Math.min(buffer.duration, start + loop)
      source.connect(gain)
      source.start(0, start)
      level(share)
    })
    .catch((error) => console.warn('[stage] a sound did not load:', error))

  return {
    level: (next) => level(next),
    stop() {
      stopped = true
      document.removeEventListener('visibilitychange', seen)
      level(0, 0.15)
      source?.stop(context.currentTime + 1)
      setTimeout(() => panner.disconnect(), 1200)
    }
  }
}
