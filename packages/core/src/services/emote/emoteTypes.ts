import type { VRM } from '@pixiv/three-vrm'
import type { Camera, Vector3 } from '@react-three/fiber'
import type { Bone, Object3D } from 'three'

// Enhanced error handling types
export type EmoteResult<T = void> = {
  success: boolean
  data?: T
  error?: string
}

/** Every feeling the face can show. */
export const EMOTIONS = [
  'neutral',
  'happy',
  'angry',
  'sad',
  'fear',
  'disgust',
  'love',
  'sleep',
  'alert'
] as const
export type EmotionType = (typeof EMOTIONS)[number]
export type PlayerVisionType = 'focused' | 'peripheral' | null

export interface FacialTarget {
  // Eye expressions
  eyeBlinkLeft: number
  eyeBlinkRight: number
  eyeSquintLeft: number
  eyeSquintRight: number
  eyeWideLeft: number
  eyeWideRight: number
  eyesLookDown: number
  eyesClosed: number

  // Brow expressions
  browDownLeft: number
  browDownRight: number
  browInnerUp: number
  browOuterUpLeft: number
  browOuterUpRight: number

  // Mouth expressions
  mouthSmile: number
  mouthFrownLeft: number
  mouthFrownRight: number
  mouthDimpleLeft: number
  mouthDimpleRight: number
  mouthLeft: number
  mouthPress: number
  mouthPressLeft: number
  mouthStretchLeft: number
  mouthStretchRight: number
  mouthShrugLower: number
  mouthShrugUpper: number
  mouthRollLower: number
  mouthRollUpper: number
  mouthPucker: number
  mouthFunnel: number
  mouthClose: number
  mouthUpperUpLeft: number
  mouthUpperUpRight: number

  // Nose expressions
  noseSneerLeft: number
  noseSneerRight: number

  // Cheek expressions
  cheekSquintLeft: number
  cheekSquintRight: number

  // Jaw expressions
  jawForward: number

  // Hand expressions (if supported)
  handFistLeft: number
  handFistRight: number

  // Head rotation (for gaze)
  headRotateX: number
  headRotateY: number
  headRotateZ: number

  // Eye rotation (for gaze)
  eyesRotateX: number
  eyesRotateY: number
}

export interface BlinkState {
  nextBlinkTime: number
  isBlinking: boolean
  blinkStartTime: number
}

export interface GazeNeckState {
  quaternions: {
    current: [number, number, number, number] | null
    default: [number, number, number, number] | null
  }
}

export interface GazeState {
  isGazing: boolean
  gazeTime: {
    start: number
    end: number
  }
  isPlayerVisible: boolean
  target: Vector3
  neckOptions: GazeNeckState
}

/** How much of what a face shows, by the names of the moods or of the whole faces in a VRM file. */
export type FaceWeights = Record<string, number>

export interface EmoteState {
  /** What the face is asked for in this frame. */
  targets: FaceWeights
  /** The part of that which is the look, as far as it has come on, without a blink over it. */
  emotionTargets: FaceWeights
  currentEmotion: EmotionType
  /** The feelings in whole faces of the head's own, where its file brings them. */
  faces?: Partial<Record<EmotionType, FaceWeights>>
  isPerforming: boolean
  performanceStartTime: number
  relaxationTime: number

  // Animation state
  blinkState: BlinkState

  // Gaze state
  gazeState: GazeState

  // Integration interfaces
  vrm?: VRM
  morphs?: { morphTargetInfluences: number[] }[]
  dictionary?: Record<string, number[]>
  bones?: Record<string, Bone>
  node?: Object3D // avatar
  camera?: Camera // viewer camera
}

export interface PerformanceData {
  emotion?: EmotionType
  whisper?: { words?: string[]; wtimes?: number[]; wdurations?: number[] } // Whisper data for lip sync coordination
  bcounter?: number // Utterance counter for gaze behavior
  relaxTime?: number // Relaxation time 
  /** How long the whole look stays before it starts to relax, ms: a smile that was asked for. */
  holdTime?: number
}
