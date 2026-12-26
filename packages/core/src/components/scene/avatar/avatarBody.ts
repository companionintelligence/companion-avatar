import type { VRM } from '@pixiv/three-vrm'
import { useEffect, useMemo, useRef } from 'react'
import { Vector3, type Object3D } from 'three'
import {
  BEARING,
  BodyMotion,
  GESTURES,
  Gestures,
  Poise,
  Shape,
  Talk,
  WAITING,
  another,
  type BodyClips,
  type Cut,
  type Gesture,
  type MotionRig,
  type Occasion,
  type Turns
} from '@ci-avatar/engine'
import { clipSeatHeight, delta as turnBetween, type Director } from '@ci-avatar/engine/walk'
import type { AnimationClip } from '../../../services/animation/animationTypes'
import { afterNextFrame } from '../../../services/animation/clipQueue'
import type { Manner } from '../../../services/animation/config/personalityConfig'
import type { useAnimationService } from '../../../services/animation/useAnimationService'
import type { EmotionType } from '../../../services/emote/emoteTypes'
import type { useEmoteService } from '../../../services/emote/useEmoteService'
import { director, onStageEvent, sight } from '../../../services/stage'
import { avatarName } from '../environment/scenes/sceneSpec'
import { lookAngles, seatDrop } from '../stage/onlooker'
import type { BoneOffsets } from './boneOffsets'
import { headMove, isHeadMove, type HeadMove } from './headMoves'
import { bodyClips, rigOf, takeFor } from './motionLibrary'

/** 1 up to `near`, easing to 0 at `far`. */
const fade = (value: number, near: number, far: number) => {
  const t = Math.min(1, Math.max(0, (far - value) / (far - near)))
  return t * t * (3 - 2 * t)
}

/** The same turns, by the names of the joints. */
const byJoint = (turns: BoneOffsets) =>
  Object.fromEntries(
    Object.entries(turns).map(([bone, turn]) => [bone[0].toLowerCase() + bone.slice(1), turn])
  ) as Turns

/** What goes on this frame that the stage knows nothing of. */
export interface Moment {
  occasion: Occasion
  /** Seconds until the line being said is over. */
  left: number
  /** Whether it is a sad one. */
  sad: boolean
  manner: Manner
  /** Whether a clip of the avatar's own needs the hands. */
  busyHands: boolean
  /** Whether the visitor would rather see it keep still. */
  still: boolean
  /** The turns of the head and the back that go with breathing, looking and speaking. */
  turns: BoneOffsets
}

/** How fast somebody of no particular manner walks, metres a second. */
const usualPace = 1.05
/** How long the avatar goes on listening after the visitor's last key, seconds. */
const typing = 2.5
/** A gesture that takes this long to arrive is no longer an answer, milliseconds. */
const tooLate = 5000
/** How quickly the eyes go over to something else. They are there in a seventh of a second, long before the head. */
const darting = 20
/** What is nearer than this does not cross the eyes any further, metres. */
const nearest = 0.5

/**
 * What one avatar's skeleton does besides the clip that is playing: what the director asks of it, the gestures it is
 * asked for, hands that go with speech, and standing about like somebody who is alive.
 */
export class AvatarBody {
  private motion?: BodyMotion
  private talk?: Talk
  private readonly gestures = new Gestures()
  /** Whether the gesture under way is only something to do while waiting. */
  private waiting = false
  private request = 0
  private readonly last = new Map<readonly Cut[], Cut>()
  private readonly poise = new Poise()
  private glance = { yaw: 0, pitch: 0 }
  /** How the head is held apart from where the avatar looks: a nod, a tilt, the turns that go with speech. */
  head = { x: 0, y: 0, z: 0 }
  /** Where the eyes are, and the way they look: over the ground, up, and how far along the ground, metres. */
  private readonly eyes = { x: 0, y: 0, z: 0, heading: NaN, pitch: 0, far: 1 }
  private readonly place = new Vector3()
  private manner?: Manner
  private nodding?: { move: HeadMove; time: number }
  private heeding = 0
  private subdued = false
  private gesture = 0
  private readonly scene?: Object3D
  private readonly rig?: MotionRig
  private readonly feminine: boolean
  private readonly stage: Pick<
    Director,
    | 'position'
    | 'yaw'
    | 'walker'
    | 'posture'
    | 'progress'
    | 'seating'
    | 'lift'
    | 'gaze'
    | 'point'
    | 'touch'
    | 'palm'
    | 'moving'
    | 'usualPace'
  >

  constructor(scene?: Object3D, rig?: MotionRig, feminine = false, stage: AvatarBody['stage'] = director) {
    this.scene = scene
    this.rig = rig
    this.feminine = feminine
    this.stage = stage
  }

  /** The walking clips have arrived. Until then the avatar glides. */
  learn(clips: BodyClips) {
    if (!this.rig || !this.scene) return
    this.motion = new BodyMotion(this.rig, clips, new Shape(this.rig, this.scene))
    this.talk = new Talk(clips.talk.phrases)
  }

  /** Before the mixer: take this layer off, so the mixer blends with its own pose. */
  restore() {
    this.motion?.restore()
  }

  /**
   * Make a gesture in one of the ways there are, and not the way it was made last. Resolves to how long it takes, in
   * seconds, or to nothing when something else was asked for meanwhile.
   */
  async make(ways: readonly Cut[], waiting = false): Promise<number | undefined> {
    if (!this.rig) return undefined
    const mine = waiting ? this.request : ++this.request
    const cut = another(ways, this.last.get(ways))
    const asked = performance.now()
    const take = await takeFor(cut, this.rig, this.feminine)
    if (mine !== this.request || performance.now() - asked > tooLate) return undefined
    this.last.set(ways, cut)
    this.waiting = waiting
    this.gestures.begin(take, cut)
    return (take.duration * (cut.loops ?? 1)) / (cut.speed ?? 1)
  }

  /** Nod, or shake the head. No clip does that, because the clips leave the head to the gaze. */
  nod(move: HeadMove) {
    this.nodding = { move, time: 0 }
  }

  /** Let go of whatever the hands and the head are doing. */
  rest() {
    this.request++
    this.gestures.end()
    this.nodding = undefined
  }

  /** The visitor is writing, which is listened to like speech. */
  heed() {
    this.heeding = typing
  }

  /**
   * After the mixer: lay everything the body does over the clip that is playing. Returns the turns that are left for
   * the caller to make, which is all of them until the clips have arrived.
   */
  update(dt: number, moment: Moment): BoneOffsets {
    const { position, yaw, walker, posture, progress, lift, gaze, point, touch, palm, moving } = this.stage
    const { manner, still, left } = moment
    if (manner !== this.manner) {
      this.manner = manner
      this.stage.usualPace = walker.pace = usualPace * manner.pace
    }
    this.heeding -= dt
    const occasion = moment.occasion === 'idle' && this.heeding > 0 ? 'listening' : moment.occasion

    const asked = moment.busyHands || !!this.nodding || (!!this.motion && this.gestures.busy && !this.waiting)
    sight.gesturing = asked
    const busy =
      asked || moving || !!(gaze || point || touch || palm) || posture === 'sitting' || posture === 'rising'
    const poised = this.poise.update(dt, occasion, manner.restless, busy || still)
    this.glance = { yaw: poised.yaw * manner.head, pitch: poised.pitch * manner.head }
    const { x, y } = this.nods(dt)
    this.head = {
      x: x + poised.nod * manner.head,
      y: y + poised.turn * manner.head,
      z: poised.tilt * manner.head
    }
    if (!this.motion || !this.talk) return moment.turns

    if (this.waiting && (busy || occasion !== 'idle')) this.gestures.end(0.5)
    if (poised.fidget)
      this.make(WAITING, true).catch((error) => console.warn('[avatar] nothing to do meanwhile:', error))

    const speaking = occasion === 'speaking' && !still
    this.subdued = moment.sad || (speaking && this.subdued)
    this.gesture += ((moment.busyHands ? 1 : 0) - this.gesture) * Math.min(1, dt * 6)
    this.motion.update(dt, {
      place: { ...position, yaw },
      posture,
      progress,
      seat: lift + clipSeatHeight,
      size: sight.size,
      gesture: this.gesture,
      acts: this.gestures.update(dt),
      point: point && this.own(point),
      touch: touch && this.own(touch),
      palm: palm && { ...palm, eyes: sight.visitor.y / sight.size },
      weight: poised.weight,
      lean: poised.lean,
      talk: this.talk.update(dt, {
        speaking,
        left,
        often: manner.often,
        size: manner.size * (this.subdued ? 0.5 : 1) * (point || touch || palm ? 0.5 : 1)
      }),
      turns: byJoint(moment.turns)
    })
    sight.grip = touch ? this.out(this.motion.palm(this.motion.graspingHand)) : undefined
    sight.palm = palm && palm.way !== 'up' ? this.out(this.motion.palm('right')) : undefined
    return {}
  }

  /** A place in the scene, as the avatar has it before it is scaled and set on its spot. */
  private own([x, y, z]: readonly number[]) {
    const { position, yaw } = this.stage
    const [dx, dz] = [x - position.x, z - position.z]
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
    return new Vector3(dx * cos - dz * sin, y, dx * sin + dz * cos).divideScalar(sight.size)
  }

  /** The other way: a place on the avatar as the scene has it. */
  private out({ x, y, z }: Vector3) {
    const { position, yaw } = this.stage
    const [sin, cos] = [Math.sin(yaw) * sight.size, Math.cos(yaw) * sight.size]
    return { x: position.x + x * cos + z * sin, y: y * sight.size, z: position.z - x * sin + z * cos }
  }

  /** The nod or the shake that was asked for, while it lasts. */
  private nods(dt: number) {
    const turned = this.nodding && headMove(this.nodding.move, (this.nodding.time += dt))
    if (!turned) this.nodding = undefined
    return turned ?? { x: 0, y: 0 }
  }

  /** Where to look, as turns from the way the body faces: at a thing, at the visitor, or at the way ahead. */
  look(dt: number): { yaw: number; pitch: number } {
    const { gaze, position, yaw, seating, moving } = this.stage
    const { size, visitor } = sight
    const eye = { ...position, y: ((this.rig?.joints.head?.at.y ?? 1.5) - seatDrop * seating) * size }
    const target = gaze ? { x: gaze[0], y: gaze[1], z: gaze[2] } : visitor
    const { yaw: turn, pitch, distance } = lookAngles(eye, yaw, target)
    // Closer than this a direction means nothing, and the eyes would swing about.
    const near = fade(-distance, -0.35, -0.12)
    const walking = this.motion?.walking ?? (moving ? 1 : 0)
    // A thing is worth a long look over the shoulder. The visitor gets a glance on the way.
    const share =
      near * (gaze ? fade(Math.abs(turn), 1.7, 2.7) : fade(Math.abs(turn), 1.2, 2.1) * (1 - 0.7 * walking))
    const way = { yaw: turn * share + this.glance.yaw, pitch: pitch * share + this.glance.pitch }

    // Kept as a heading in the scene, so the eyes stay on what they are on while the body turns under them.
    const { eyes } = this
    const heading = yaw + way.yaw
    const far = Math.max(nearest, distance)
    const step = Number.isNaN(eyes.heading) ? 1 : 1 - Math.exp(-darting * dt)
    const off = Number.isNaN(eyes.heading) ? 0 : turnBetween(heading, eyes.heading)
    Object.assign(eyes, eye, { heading: heading + off * (1 - step) })
    eyes.pitch += (way.pitch - eyes.pitch) * step
    eyes.far += (far - eyes.far) * step
    return way
  }

  /** The place the eyes are on, in the world. */
  seen(): Vector3 {
    const { x, y, z, heading, pitch, far } = this.eyes
    this.place.set(x + Math.sin(heading) * far, y + Math.tan(pitch) * far, z + Math.cos(heading) * far)
    let avatar = this.scene
    while (avatar && avatar.name !== avatarName) avatar = avatar.parent ?? undefined
    return avatar?.parent?.localToWorld(this.place) ?? this.place
  }
}

/** The face that goes with a gesture, where it has one. */
const FACES: Partial<Record<Gesture, EmotionType>> = {
  wave: 'happy',
  dance: 'happy',
  clap: 'happy',
  cheer: 'happy',
  pose: 'happy',
  jump: 'happy',
  guns: 'happy',
  peace: 'happy',
  loosen: 'happy',
  gasp: 'alert',
  amaze: 'alert',
  yawn: 'sleep'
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

/** One avatar's body on the stage. Its frame loop calls the parts in order; see AvatarModel. */
export function useAvatarBody(options: AvatarBodyOptions): AvatarBody {
  const { scene, vrm, feminine, staged } = options
  // Read here, in render, because the first mixer tick poses the skeleton.
  const body = useMemo(
    () => new AvatarBody(scene, scene && rigOf(scene, vrm), feminine),
    [scene, vrm, feminine]
  )
  const latest = useRef(options)
  latest.current = options

  useEffect(() => {
    if (!staged) return
    let current = true
    bodyClips(feminine).then(
      async (clips) => {
        // Fitting them to this avatar takes a while too.
        await afterNextFrame()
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
    /** The look that came with the last gesture. */
    let worn: EmotionType | undefined
    const make = async (ways: readonly Cut[], face?: EmotionType) => {
      const seconds = await body.make(ways)
      const emotes = latest.current.emoteService
      if (!seconds || !emotes) return
      // It goes when another gesture takes over, but a look that was asked for by itself stays.
      const over = worn && worn === emotes.state.emote.currentEmotion
      worn = face
      if (face) emotes.actions.performAction({ emotion: face, holdTime: seconds * 600 })
      else if (over) emotes.actions.performAction({ emotion: 'neutral' })
    }
    const stop = onStageEvent((event) => {
      const failed = (error: unknown) => console.warn('[avatar] a gesture did not load:', error)
      if (event.type === 'perform') {
        const { move } = event
        if (isHeadMove(move)) body.nod(move)
        else if (move !== 'spin') make(GESTURES[move], FACES[move]).catch(failed)
      }
      const bearing = event.type === 'feel' && BEARING[event.feeling]
      if (bearing) body.make(bearing).catch(failed)
      if (event.type === 'still') {
        body.rest()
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
    const typed = ({ target }: Event) => {
      if (target instanceof HTMLElement && target.matches('.chat-input')) body.heed()
    }
    document.addEventListener('input', typed)
    return () => {
      body.rest()
      stop()
      document.removeEventListener('input', typed)
    }
  }, [body, staged])

  return body
}
