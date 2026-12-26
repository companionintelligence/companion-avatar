/**
 * audioGraph.ts — one AudioContext for the life of the page.
 *
 * `playAudioBuffer` used to do `new AudioContext()` per utterance and never
 * close it. Browsers cap concurrent contexts — Chrome at around six — and a
 * single spoken reply is many "breath" chunks, so a normal conversation walks
 * straight into the cap and then fails to construct one at all. Every subsequent
 * utterance is silent, which reads as the companion simply having stopped
 * talking.
 *
 * Sharing one context also makes the lip-sync clock coherent: `currentTime` is
 * per-context, so scheduling a viseme against a different context than the one
 * playing the audio is a category error that happens to look like drift.
 */

type Vec3 = [number, number, number]

let context: AudioContext | null = null
let analyser: AnalyserNode | null = null
let panner: PannerNode | null = null
/** Whether a scene says where the listener is. */
let placed = false

export interface SharedAudioGraph {
  context: AudioContext
  /** Shared analyser; everything routed through here is visible to lip-sync. */
  analyser: AnalyserNode | null
  /**
   * HRTF panner at the avatar's head, when spatial audio is on.
   *
   * Absorbed from CI-Spatial-Agent-Web-2, which spatialised the voice from the
   * start. In XR especially, a voice that arrives from the middle of your skull
   * rather than from the person in front of you breaks presence more completely
   * than any visual flaw — the avatar stops being somewhere in the room.
   */
  panner: PannerNode | null
}

/**
 * The shared graph, created on first use.
 *
 * Autoplay policy means a context created before a user gesture starts
 * `suspended`; callers should `resume()` when they have one. Returns null where
 * there is no sound to be had: in node, and on a device that refuses a context.
 */
export function getAudioGraph(): SharedAudioGraph | null {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null

  if (!context || context.state === 'closed') {
    try {
      context = new AudioContext()
    } catch {
      return null
    }
    analyser = null
  }

  if (!analyser && typeof context.createAnalyser === 'function') {
    try {
      analyser = context.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.8
      analyser.connect(context.destination)
    } catch {
      analyser = null
    }
  }

  return { context, analyser, panner }
}

/** The parts of three's Vector3 a position is read from. */
interface Place {
  x: number
  y: number
  z: number
}

const voiceAt = { x: NaN, y: NaN, z: NaN }
const near = (a: Place, b: Place, within: number) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < within

/**
 * Route the voice through an HRTF panner at `position`, creating it on first use.
 *
 * Call with null to go back to non-spatial output — the right default on a flat
 * desktop viewport, where the avatar is a bust on screen rather than a body in
 * the room, and HRTF just makes it sound off-centre.
 *
 * A walking avatar calls this every frame. `within` skips moves too small to hear, metres.
 */
export function setVoicePosition(position: Vec3 | null, within = 0): void {
  // Every avatar says this as it appears. Without a panner there is nothing to undo, and building the graph takes a while.
  if (!position && !panner) return
  if (position && panner && within && near({ x: position[0], y: position[1], z: position[2] }, voiceAt, within)) return
  const graph = getAudioGraph()
  if (!graph) return
  const { context: ctx, analyser: node } = graph

  if (!position) {
    if (panner) {
      try {
        panner.disconnect()
      } catch {
        // Already detached.
      }
      panner = null
      // Reconnect the analyser straight to the speakers.
      try {
        node?.disconnect()
        node?.connect(ctx.destination)
      } catch {
        // Ignore: the graph is torn down.
      }
    }
    return
  }

  if (!panner) {
    panner = ctx.createPanner()
    panner.panningModel = 'HRTF'
    panner.distanceModel = 'inverse'
    panner.refDistance = placed ? conversational : 1
    // A conversational voice should not vanish across a room; a gentle rolloff
    // keeps it audible while still placing it.
    panner.rolloffFactor = 0.6
    panner.connect(ctx.destination)
    try {
      node?.disconnect()
      node?.connect(panner)
    } catch {
      // If the analyser is gone, the panner is still connected to destination.
    }
  }

  const [x, y, z] = position
  Object.assign(voiceAt, { x, y, z })
  if (panner.positionX) {
    panner.positionX.value = x
    panner.positionY.value = y
    panner.positionZ.value = z
  } else {
    // Safari still ships the deprecated setter.
    ;(panner as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(x, y, z)
  }
}

/**
 * Within this distance the voice is as loud as it was recorded, metres. A little more than a panner's own
 * default, so that the opening view of a room is no quieter than before the listener stood in it.
 */
const conversational = 1.5

const ears = { at: { x: NaN, y: NaN, z: NaN }, ahead: { x: NaN, y: NaN, z: NaN } }

/**
 * Where the visitor listens from: the camera, or the headset. Without this the voice of an avatar across the
 * room, or behind the visitor, comes from the same place whichever way they turn. Called every frame.
 */
export function setEars(at: Place, ahead: Place, up: Place): void {
  // The graph is made when there is something to hear, not because a scene is on screen.
  if (!context || context.state === 'closed') return
  if (placed && near(at, ears.at, 0.02) && near(ahead, ears.ahead, 0.02)) return
  Object.assign(ears.at, { x: at.x, y: at.y, z: at.z })
  Object.assign(ears.ahead, { x: ahead.x, y: ahead.y, z: ahead.z })
  const { listener } = context
  if (!listener) return
  if (!placed && panner) panner.refDistance = conversational
  placed = true
  if (listener.positionX) {
    listener.positionX.value = at.x
    listener.positionY.value = at.y
    listener.positionZ.value = at.z
    listener.forwardX.value = ahead.x
    listener.forwardY.value = ahead.y
    listener.forwardZ.value = ahead.z
    listener.upX.value = up.x
    listener.upY.value = up.y
    listener.upZ.value = up.z
  } else {
    // Firefox still has only the older pair.
    listener.setPosition(at.x, at.y, at.z)
    listener.setOrientation(ahead.x, ahead.y, ahead.z, up.x, up.y, up.z)
  }
}

/** Whether anything has asked for sound yet. */
export const hasAudioGraph = (): boolean => context !== null

/** Let sound out again after the browser has held it back — call from a user-gesture handler. */
export async function resumeAudioGraph(): Promise<void> {
  const graph = getAudioGraph()
  // Not only "suspended": a phone calls it "interrupted" when a call or another app took the sound away.
  if (!graph || graph.context.state === 'running') return
  try {
    await graph.context.resume()
  } catch {
    // A resume outside a gesture is rejected; the next gesture will retry.
  }
}

/** Safari takes these for a tap or a key press. A touch counts once it ends, so `touchstart` is too early. */
const GESTURES = ['touchend', 'click', 'keydown']

/** Calls `wake` on every tap and key press until it has worked: a browser does not take each of them for a gesture. */
function onGesturesUntilAwake(wake: () => boolean | Promise<boolean>): () => void {
  const attempt = async () => {
    if (await wake()) stop()
  }
  const stop = () => GESTURES.forEach((type) => window.removeEventListener(type, attempt, true))
  GESTURES.forEach((type) => window.addEventListener(type, attempt, true))
  return stop
}

const wakeSound = async () => {
  await resumeAudioGraph()
  return getAudioGraph()?.context.state !== 'suspended'
}

/** iPhone, iPad and Vision Pro, where every browser is Safari underneath. An iPad calls itself a Mac, but no Mac has a touch screen. */
const isAppleTouchDevice = () => navigator.vendor.startsWith('Apple') && navigator.maxTouchPoints > 1

/**
 * On those devices the browser's own voice has a lock of its own: it drops every sentence, without a word, until one was
 * spoken inside a click or a key press. A touch that wakes the sound can be too little. An empty sentence will do.
 *
 * Nowhere else: in Chrome on Linux an empty sentence silences the voice until the browser is restarted.
 */
const wakeBrowserVoice = () => {
  if (!isAppleTouchDevice() || !('speechSynthesis' in window) || speechSynthesis.speaking) return true
  speechSynthesis.speak(new SpeechSynthesisUtterance(''))
  const taken = speechSynthesis.speaking || speechSynthesis.pending
  // So that no reply can end up waiting behind it.
  speechSynthesis.cancel()
  return taken
}

/**
 * Wakes the sound and the browser's own voice on the first tap or key press. Safari on iPhone keeps a page silent until
 * it asks for them inside one, and a reply comes too late for that. Returns what stops the waiting.
 */
export function wakeAudioOnFirstGesture({ browserVoice = true } = {}): () => void {
  const stops = [onGesturesUntilAwake(wakeSound)]
  if (browserVoice) stops.push(onGesturesUntilAwake(wakeBrowserVoice))
  return () => stops.forEach((stop) => stop())
}

/** Test hook — drops the shared graph so a fresh one is created. */
export function __resetAudioGraph(): void {
  context = null
  analyser = null
  panner = null
  placed = false
  Object.assign(voiceAt, { x: NaN, y: NaN, z: NaN })
}
