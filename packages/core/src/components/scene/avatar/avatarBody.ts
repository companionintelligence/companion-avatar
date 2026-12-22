import type { VRM } from '@pixiv/three-vrm'
import { useEffect, useMemo, useRef } from 'react'
import { Vector3, type Object3D } from 'three'
import { BodyMotion, type BodyClips, type MotionRig } from '@ci-avatar/engine'
import { clipSeatHeight, type Director, type Move } from '@ci-avatar/engine/walk'
import type { useAnimationService } from '../../../services/animation/useAnimationService'
import type { AnimationClip } from '../../../services/animation/animationTypes'
import type { useEmoteService } from '../../../services/emote/useEmoteService'
import { director, onStageEvent, sight } from '../../../services/stage'
import { lookAngles, seatDrop } from '../stage/onlooker'
import { GESTURES, bodyClips, gestureFor, rigOf } from './motionLibrary'
import { headMove, isHeadMove, type HeadMove } from './headMoves'

/** 1 up to `near`, easing to 0 at `far`. */
const fade = (value: number, near: number, far: number) => {
  const t = Math.min(1, Math.max(0, (far - value) / (far - near)))
  return t * t * (3 - 2 * t)
}

/**
 * What the director asks of one avatar's skeleton: walking, sitting, pointing, where to look, and the moves of
 * the head that no clip makes. The avatar's own clips keep playing underneath.
 */
export class AvatarBody {
  private motion?: BodyMotion
  private gesture = 0
  private nodding?: { move: HeadMove; time: number }
  private readonly aim = new Vector3()
  private readonly rig?: MotionRig
  private readonly stage: Pick<
    Director,
    | 'position'
    | 'yaw'
    | 'walker'
    | 'turned'
    | 'posture'
    | 'progress'
    | 'seating'
    | 'lift'
    | 'gaze'
    | 'point'
    | 'touch'
    | 'moving'
  >

  constructor(rig?: MotionRig, stage: AvatarBody['stage'] = director) {
    this.rig = rig
    this.stage = stage
  }

  /** The walking clips have arrived. Until then the avatar glides. */
  learn(clips: BodyClips) {
    if (this.rig) this.motion = new BodyMotion(this.rig, clips)
  }

  /** Before the mixer: take this layer off, so the mixer blends with its own pose. */
  restore() {
    this.motion?.restore()
  }

  /** After the mixer: lay the walk, the seat or the pointing arm over the clip that is playing. */
  update(dt: number, busyHands: boolean) {
    sight.gesturing = busyHands || !!this.nodding
    this.gesture += ((busyHands ? 1 : 0) - this.gesture) * Math.min(1, dt * 6)
    if (this.nodding) this.nodding.time += dt
    if (!this.motion) return
    const { walker, turned, posture, progress, lift, position, yaw } = this.stage
    const point = this.stage.touch ?? this.stage.point
    const { size } = sight
    if (point) {
      const [dx, dz] = [point[0] - position.x, point[2] - position.z]
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
      this.aim.set(dx * cos - dz * sin, point[1], dx * sin + dz * cos).divideScalar(size)
    }
    this.motion.update(dt, {
      speed: walker.speed,
      travelled: walker.travelled,
      turned,
      posture,
      progress,
      seat: lift + clipSeatHeight,
      size,
      gesture: this.gesture,
      point: point ? this.aim : undefined
    })
  }

  /** Where to look, as turns from the way the body faces: at a thing, at the visitor, or at the way ahead. */
  look(): { yaw: number; pitch: number } {
    const { gaze, position, yaw, seating, moving } = this.stage
    const { size, visitor } = sight
    const eye = { ...position, y: ((this.rig?.joints.head?.at.y ?? 1.5) - seatDrop * seating) * size }
    const target = gaze ? { x: gaze[0], y: gaze[1], z: gaze[2] } : visitor
    const { yaw: turn, pitch, distance } = lookAngles(eye, yaw, target)
    // Closer than this a direction means nothing, and the eyes would swing about.
    const near = fade(-distance, -0.35, -0.12)
    const walking = this.motion?.walking ?? (moving ? 1 : 0)
    // A thing is worth a long look over the shoulder. The visitor gets a glance on the way.
    const share = gaze ? fade(Math.abs(turn), 1.7, 2.7) : fade(Math.abs(turn), 1.2, 2.1) * (1 - 0.7 * walking)
    return { yaw: turn * share * near, pitch: pitch * share * near }
  }

  /** The nod or shake in progress, on top of wherever the head is turned. */
  nod(): { x: number; y: number } | undefined {
    const turn = this.nodding && headMove(this.nodding.move, this.nodding.time)
    if (!turn) this.nodding = undefined
    return turn
  }
  startNod(move: HeadMove) {
    this.nodding = { move, time: 0 }
  }
  stopNod() {
    this.nodding = undefined
  }
}

interface AvatarBodyOptions {
  scene?: Object3D
  vrm?: VRM
  feminine: boolean
  /** Whether a stage is moving this avatar. */
  staged: boolean
  idle: AnimationClip
  animationService?: ReturnType<typeof useAnimationService>
  emoteService?: ReturnType<typeof useEmoteService>
}

/** A gesture that takes this long to arrive is no longer an answer, milliseconds. */
const tooLate = 5000

/** One avatar's body on the stage. Its frame loop calls the parts in order; see AvatarModel. */
export function useAvatarBody(options: AvatarBodyOptions): AvatarBody {
  const { scene, vrm, feminine, staged } = options
  // Read here, in render, because the first mixer tick poses the skeleton.
  const body = useMemo(() => new AvatarBody(scene && rigOf(scene, vrm)), [scene, vrm])
  const latest = useRef(options)
  latest.current = options

  useEffect(() => {
    if (!staged) return
    let current = true
    bodyClips(feminine).then(
      (clips) => {
        if (current && clips) body.learn(clips)
      },
      (error) => console.warn('[avatar] the walking clips did not load, so the avatar glides:', error)
    )
    return () => {
      current = false
      body.restore()
    }
  }, [body, feminine, staged])

  useEffect(() => {
    if (!staged) return
    let request = 0
    const perform = async (move: Move) => {
      const mine = ++request
      if (isHeadMove(move)) return body.startNod(move)
      const rig = scene && rigOf(scene, vrm)
      if (!rig || !(move in GESTURES)) return
      const asked = performance.now()
      const { clip, entry, face } = await gestureFor(move as keyof typeof GESTURES, rig, feminine)
      const { animationService, emoteService, idle } = latest.current
      if (mine !== request || performance.now() - asked > tooLate || !animationService?.actions.addClip(clip))
        return
      const { clearQueue, performAction } = animationService.actions
      clearQueue()
      performAction({ clip: entry, immediate: true, loopCount: entry.loopCount, blendTime: entry.blendTime })
      performAction({ clip: idle, loopCount: Infinity, blendTime: 600 })
      if (face) emoteService?.actions.performAction({ emotion: face, relaxTime: entry.duration })
    }
    const stop = onStageEvent((event) => {
      if (event.type === 'perform')
        perform(event.move).catch((error) => console.warn(`[avatar] could not ${event.move}:`, error))
      if (event.type === 'still') {
        request++
        body.stopNod()
        const { animationService, idle } = latest.current
        if (animationService?.actions.getCurrentInfo().currentClip?.name !== idle.name)
          animationService?.actions.performAction({
            clip: idle,
            immediate: true,
            loopCount: Infinity,
            blendTime: 350
          })
      }
    })
    return () => {
      request++
      stop()
    }
  }, [body, feminine, scene, staged, vrm])

  return body
}
