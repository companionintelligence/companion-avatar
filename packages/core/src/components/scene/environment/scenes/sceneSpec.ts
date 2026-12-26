import type { Stage } from '@ci-avatar/engine/walk'
import type { EmotionType } from '../../../../services/emote/emoteTypes'
import type { LoopSound } from '../../../../services/stage/loopSound'
import type { EnvironmentPreset } from '../environmentTypes'

/**
 * The camera and light a scene is staged for.
 *
 * The studio's 0.5 / 1 / 1 are the values Scene3D always had inline, so the default look, and every committed
 * product screenshot of it, is unchanged. Leave them alone.
 */
export interface SceneLook {
  /**
   * How far in front of the head the camera parks, metres. `sceneConfig.cameraPosition` is not where it ends
   * up: AvatarModel finds the head on load and calls onHeadLocated, and useCameraFraming puts the camera and
   * its target there. So this is the only real framing control. At 0.5 m only the face is in the picture, and
   * nothing of a room. From about 2 m the walls and the furniture come into it, and the avatar is a mid-shot.
   */
  cameraDistance: number
  /** Multiplier on the life-size figure in a furnished scene. Real-room AR keeps the original scale. */
  figureScale?: number
  /**
   * The same on a tall screen. three holds the vertical field of view and derives the horizontal one, so a
   * frame 1280 wide sees ±0.830 m per metre of distance and one 360 wide sees ±0.262 m, 3.2 times less. Full
   * parity would leave the avatar a doll. This is the compromise: far enough back that the room wraps the
   * figure, close enough that the figure is still the subject.
   */
  portraitCameraDistance: number
  /**
   * Metres the camera looks below the head, pitching it down. 0 is the eyeline. A tall frame drops the pitch:
   * further down would bury the avatar in the bottom third.
   */
  cameraTargetDrop: number
  portraitCameraTargetDrop: number
  /** Metres the camera looks to the side of the head on a wide screen, to show what stands beside the avatar. */
  shift?: number
  /** The nearest the visitor can bring the camera, metres. 1 when left out. */
  closest?: number
  /** Keeps the visitor's camera over the floor, in a room that is only finished on the inside. */
  indoors?: boolean
  /**
   * How much of the studio's HDRI reaches the scene, as scene.environmentIntensity. It is a bright white
   * lightbox: right for a bust on a dark page at less than half its strength, overwhelming in a room.
   * material.envMapIntensity does nothing here: at 0 on every material the floor did not change.
   */
  iblIntensity: number
  /**
   * Multiplier on the studio's directional lights and ambient. They are a product-shot rig aimed at a floating
   * figure. At full strength inside a room they flatten it and wash the walls, and scaled back the room's own
   * lamps become the light you read.
   */
  rigScale: number
}

type Vec3 = readonly [number, number, number]

/** Light on the avatar. A baked room carries its own light, so these only have to match it. */
export type RoomLight =
  /** From all round: `color` from above and `ground` from below. */
  | { kind: 'sky'; color: string; ground: string; intensity: number }
  /** From far away, in the direction of `from`: the sun, or a big window. */
  | { kind: 'sun'; color: string; intensity: number; from: Vec3 }
  /** From a lamp, no farther than `reach` metres. */
  | { kind: 'lamp'; color: string; intensity: number; at: Vec3; reach: number }

/**
 * What a thing does while it is in use, besides what its room moves or lights up for it (`moving` in
 * `scripts/rooms/kit.py`).
 */
export interface Effect {
  /** Heard from the thing's own place, and quieter while the avatar talks. */
  sound?: LoopSound
  /** Light it throws on the avatar. */
  light?: RoomLight
}

/** A room modelled and lit by `scripts/rooms`, in one file with its light baked in. */
export interface BakedRoomSpec {
  model: string
  lights: readonly RoomLight[]
}

/** Something a host can be asked about that is not a thing to walk to. */
export interface GuideTopic {
  id: string
  /**
   * Whole words or phrases that raise it wherever they are said, in lower case. None for a farewell: `smallTalk.ts`
   * knows one from "You have a nice smile" by the whole message, and finds the topic by its id.
   */
  words: readonly string[]
  line: string
  emotion?: EmotionType
}

/**
 * What the host of a scene says about it when no model is connected, and what a model is told.
 *
 * Every line here is spoken, and recorded in the host's voice: short sentences, each ending in one of . ! ?, with no
 * other full stops in them ("Doctor", not "Dr.") and numbers written as words. A line keeps its recording only while
 * its words stay exactly the same.
 */
export interface SceneGuide {
  /** The answer to "hello" and "who are you?". */
  hello: string
  /** For a model: what is here, in a sentence that starts "The visitor can see". */
  setting: string
  topics: readonly GuideTopic[]
  /** The answer to anything else. It says that the replies are scripted, and what to ask instead. */
  otherwise: string
  /** Two questions to offer on buttons. Each is answered by a thing or a topic. */
  asks: readonly GuideAsk[]
}

export interface GuideAsk {
  /** On the button: one or two words. */
  label: string
  ask: string
  /** A picture for the button, one of the names in the page's SceneConsole. */
  icon?: string
}

/**
 * Everything about a scene but how it is drawn: what the settings list, the page and the avatar's feet
 * need to know. It holds no three.js, so the settings panel can read it. `rooms.tsx` draws them.
 */
export interface SceneSpec {
  id: EnvironmentPreset
  label: string
  /** Shorter, for the console of a scene with a host. */
  title?: string
  /** What draws the room, unless rooms.tsx has a component of its own for it. */
  baked?: BakedRoomSpec
  /** One line for the settings list. */
  about: string
  look: SceneLook
  /** Open floor, furniture, and what can be shown, sat on and asked about. */
  stage: Stage
  /** Whether there is a room around the avatar, which a voice should come from inside of. */
  room: boolean
  /** For a room lit from all over, where the avatar has a soft shadow at its feet and casts none. */
  softShadow?: boolean
  /**
   * Who is at home here, as an avatar source. They open with the scene. The person's own choice of avatar is kept for
   * the scenes that have no host.
   */
  host?: string
  guide?: SceneGuide
  /** The room's own sound, a loop. */
  sound?: string
  /** By a thing's id, for the things with a `use`. */
  effects?: Readonly<Record<string, Effect>>
}

/** The names of the groups the room and the avatar are drawn in, for whoever needs to tell them apart. */
export const roomName = 'scene-room'
export const avatarName = 'scene-avatar'
