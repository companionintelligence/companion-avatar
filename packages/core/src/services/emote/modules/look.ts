import { FACE_LAYERS, type FaceCompositor, type FaceRig } from '@ci-avatar/engine'
import type { VRM } from '@pixiv/three-vrm'

import { translateEmoteTargets } from '../../face/emoteVocabulary'
import { moodConfigurations } from '../configs/moodConfigurations'
import { EMOTIONS, type EmoteState, type EmotionType, type FaceWeights } from '../emoteTypes'

/** How quickly a look comes and goes, seconds. After three times this it is nearly all there, as on a person. */
const LOOK_TIME = 0.09

/** How much of a head's own face is left while it speaks: the mouth in it is not the voice's. */
const WHILE_SPEAKING = 0.5

/**
 * The feelings in the whole faces that VRM files bring, by VRM's names for them. Most files have a laugh with the
 * eyes shut for `happy`, so a smile is made of `relaxed` and a little of that.
 */
const OWN_FACES: Partial<Record<EmotionType, FaceWeights>> = {
  neutral: { neutral: 1 },
  happy: { relaxed: 0.6, happy: 0.35 },
  love: { relaxed: 1 },
  sad: { sad: 1 },
  angry: { angry: 0.7 },
  disgust: { angry: 0.5, sad: 0.4 },
  alert: { surprised: 0.7 },
  fear: { surprised: 0.35, sad: 0.6 }
}

/**
 * The feelings in the faces of this file, for a head without the single shapes the moods are written in. Drawn people
 * are like that. Put together from the few shapes they do have, every mood is a slightly open mouth.
 */
export function ownFaces(vrm: VRM): EmoteState['faces'] {
  const names = Object.keys(vrm.expressionManager?.expressionMap ?? {})
  if (names.includes('jawOpen')) return undefined
  // VRM 0 has no word for surprise, and its files spell that one as they like.
  const spelled = new Map(names.map((name) => [name.toLowerCase(), name]))
  const faces: EmoteState['faces'] = {}
  for (const emotion of EMOTIONS) {
    const face = Object.entries(OWN_FACES[emotion] ?? {})
    if (face.length > 0 && face.every(([name]) => spelled.has(name)))
      faces[emotion] = Object.fromEntries(face.map(([name, weight]) => [spelled.get(name)!, weight]))
  }
  return faces
}

const lookOf = ({ faces }: EmoteState, emotion: EmotionType): FaceWeights =>
  faces?.[emotion] ?? (moodConfigurations[emotion].baseline as FaceWeights)

/**
 * Brings the face a step nearer to the look it should have: all of it until `performanceStartTime`, less and less of
 * it from there to `relaxationTime`, and then the calm face again.
 */
export function updateLook(state: EmoteState, delta: number, speaking: boolean): void {
  const left = state.relaxationTime - performance.now()
  if (state.isPerforming && left <= 0) {
    state.isPerforming = false
    state.currentEmotion = 'neutral'
  }
  const look = lookOf(state, state.currentEmotion)
  const calm = lookOf(state, 'neutral')
  const fade = state.relaxationTime - state.performanceStartTime
  const share = state.isPerforming ? Math.min(1, left / fade) ** 3 : 1
  const most = speaking && state.faces ? WHILE_SPEAKING : 1
  const step = 1 - Math.exp(-delta / LOOK_TIME)
  for (const name in { ...state.emotionTargets, ...calm, ...look }) {
    const goal = most * ((calm[name] ?? 0) * (1 - share) + (look[name] ?? 0) * share)
    let next = state.emotionTargets[name] ?? 0
    next += (goal - next) * step
    if (Math.abs(goal - next) < 1e-3) next = goal
    if (next === 0) {
      delete state.emotionTargets[name]
      delete state.targets[name]
    } else state.emotionTargets[name] = state.targets[name] = next
  }
}

/** Hands the face its look for this frame. Returns the names that neither the vocabulary nor this head knows. */
export function publishLook(compositor: FaceCompositor, rig: FaceRig, targets: FaceWeights): string[] {
  const { weights, unmapped } = translateEmoteTargets(targets)
  compositor.setAll(FACE_LAYERS.EMOTION, weights)
  // A whole face goes by the name it has in its file, which is in no vocabulary.
  for (const name of unmapped) if (rig.has(name)) compositor.set(FACE_LAYERS.EMOTION, name, targets[name])
  return unmapped.filter((name) => !rig.has(name))
}
