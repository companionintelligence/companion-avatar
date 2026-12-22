import type { Stage } from '@ci-avatar/engine/walk'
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
   * its target there. So this is the only real framing control. Measured at 0.5 m in the research lab (fov 50,
   * aspect 1.78): none of its 11 machines and none of its walls had a corner in the frame. 2.4 m brings the
   * back wall, both side walls and the terminal row into shot and keeps the avatar a mid-shot.
   */
  cameraDistance: number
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
  /**
   * How much of the studio's HDRI reaches the scene, as scene.environmentIntensity. It is a bright white
   * lightbox: right for a bust on a dark page, overwhelming in a room. Measured at 1 in the research lab, the
   * cabinets clipped to white and a #0a1418 floor rendered at (169,182,195). material.envMapIntensity does
   * nothing here: at 0 on every material the floor did not change.
   */
  iblIntensity: number
  /**
   * Multiplier on the studio's directional lights and ambient. They are a product-shot rig aimed at a floating
   * figure. At full strength inside a room they flatten it and wash the walls, and scaled back the room's own
   * lamps become the light you read.
   */
  rigScale: number
}

/**
 * Everything about a scene but how it is drawn: what the settings list, the page and the avatar's feet
 * need to know. It holds no three.js, so the settings panel can read it. `rooms.tsx` draws them.
 */
export interface SceneSpec {
  id: EnvironmentPreset
  label: string
  /** One line for the settings list. */
  about: string
  look: SceneLook
  /** Open floor, furniture, and what can be shown, sat on and asked about. */
  stage: Stage
  /** Whether there is a room around the avatar, which a voice should come from inside of. */
  room: boolean
  /** For a room lit from all over, where the avatar has a soft shadow at its feet and casts none. */
  softShadow?: boolean
}

/** The names of the groups the room and the avatar are drawn in, for whoever needs to tell them apart. */
export const roomName = 'scene-room'
export const avatarName = 'scene-avatar'
