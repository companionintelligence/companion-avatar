import type { AnimationCategory, AnimationClip, ComingClips } from './animationTypes'
import { getGreetClip, getIdleClip } from './config/animationClips'

/** What a conversation asks for comes first. The dances and the throw can wait. */
const ORDER: readonly AnimationCategory[] = ['gesture', 'communication', 'expression', 'idle', 'movement', 'action']

/**
 * An avatar's clips in the order to load them: the one it stands with, without which it cannot be shown, the one it greets
 * with, and then the others by how soon they are likely to be needed.
 */
export const clipsInOrder = (catalog: Record<string, AnimationClip>): AnimationClip[] => {
  const others = Object.values(catalog).sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category))
  return [...new Set([getIdleClip(catalog), getGreetClip(catalog), ...others])]
}

/**
 * Resolves once another frame has been drawn, for one caller per frame. One that is urgent does not wait for the others. A
 * page in the background, or behind a headset's own picture, draws none: then it is every fifth of a second.
 */
export const afterNextFrame = (() => {
  let line = Promise.resolve()
  const frame = () =>
    new Promise<void>((go) => {
      requestAnimationFrame(() => setTimeout(go))
      setTimeout(go, 200)
    })
  return (isUrgent = false) => (isUrgent ? frame() : (line = line.then(frame)))
})()

export interface ClipQueueOptions<File> {
  /** Loads a file. It waits for its `turn` before it does any work that takes a while. */
  load: (path: string, turn: () => Promise<void>) => Promise<File>
  /** Takes a clip and the file it is in, once it has arrived. */
  take: (clip: AnimationClip, file: File) => void
  /** Waited for before a file is read and before each `take`, so that a frame is drawn between any two of them. */
  turn?: (isUrgent?: boolean) => Promise<void>
  /** How many clips are loaded at the same time, once the first is there. */
  atOnce?: number
}

/**
 * Loads the clips of an avatar that is already shown. The first has the network to itself: it is the greeting, which is
 * wanted at once. Each is read and then handed over in a frame of its own, because either takes milliseconds and forty of
 * them in one go would make the avatar stop. A clip that fails to load is left out.
 */
export const queueClips = <File>(
  clips: readonly AnimationClip[],
  { load, take, turn = afterNextFrame, atOnce = 3 }: ClipQueueOptions<File>
): ComingClips & { start: () => void; stop: () => void } => {
  const waiting = [...clips]
  const coming = new Set(clips.map(({ name }) => name))
  /** Those of them that are wanted at once. */
  const hurried = new Set<string>()
  /** Ends the wait of a clip for its turn. */
  const go = new Map<string, () => void>()
  let loading = 0
  let running = false

  const bring = async (clip: AnimationClip) => {
    loading++
    const itsTurn = async () => {
      if (!hurried.has(clip.name)) await Promise.race([turn(), new Promise<void>((resolve) => go.set(clip.name, resolve))])
    }
    try {
      const file = await load(clip.path, itsTurn)
      // Not even a clip that is wanted at once is read and handed over in the same frame
      await (hurried.has(clip.name) ? turn(true) : itsTurn())
      if (running) take(clip, file)
      else waiting.unshift(clip)
    } catch (error) {
      console.warn(`[avatar] left out the clip ${clip.name}:`, error)
    }
    if (!waiting.includes(clip)) {
      coming.delete(clip.name)
      hurried.delete(clip.name)
    }
    loading--
    fill()
  }
  const fill = () => {
    // Beside one that is wanted at once nothing else is started: on a slow line it would come too late to be played
    const most = coming.size === clips.length || hurried.size > 0 ? 1 : atOnce
    while (running && loading < most && waiting.length > 0) void bring(waiting.shift()!)
  }

  return {
    start: () => {
      running = true
      fill()
    },
    stop: () => {
      running = false
    },
    awaits: (name) => coming.has(name),
    hurry: (name) => {
      if (!coming.has(name)) return
      hurried.add(name)
      go.get(name)?.()
      const at = waiting.findIndex((clip) => clip.name === name)
      if (at < 0) return
      const [clip] = waiting.splice(at, 1)
      if (running) void bring(clip)
      else waiting.unshift(clip)
    }
  }
}
