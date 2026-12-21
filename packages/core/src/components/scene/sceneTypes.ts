import { ANIMATION_CLIPS } from "../../services/animation/config/animationClips"
import { AvatarOptions } from "./avatar/AvatarOptions"
import type { AvatarLightingPreset } from '../avatar/AvatarLightingRig'
import type { AvatarSizePreset } from '../avatar/avatarSizing'
import type { EnvironmentPreset } from "./environment/environmentTypes"

export interface SceneConfig {
  near: number
  far: number
  cameraPosition: [number, number, number]
  cameraTarget: [number, number, number]
  background?: number
  enableAxes?: boolean
  roomLighting?: boolean
  /** Which built environment (if any) surrounds the avatar. Defaults to 'none' — the
   *  plain studio viewport — so existing callers are unaffected. */
  environment?: EnvironmentPreset
  /** Flat-screen Bay 07 composition. Immersive cameras always track the viewer. */
  bayFraming?: 'room' | 'full' | 'mid' | 'upper' | 'head'
  /** Optional standalone lighting preset for embeds and product-shot scenes. */
  lightingPreset?: AvatarLightingPreset
  /** Optional scale preset for the avatar inside the scene. */
  avatarSize?: AvatarSizePreset
}

export interface AvatarConfig {
  uuid: string
  modelUrl: string
  position: [number, number, number]
  animationUrl?: string
  visible: boolean
}

export interface LightConfig {
  type: 'directional' | 'ambient' | 'point'
  intensity: number
  color: number
  position?: [number, number, number]
}

export const sceneConfig: SceneConfig = {
  near: 0.1,
  far: 100,
  cameraPosition: [0, 1.8, -2],
  cameraTarget: [0, 1.5, 0],
  background: 0x1a1a1a,
  roomLighting: true
}

export const defaultAvatarConfig: AvatarConfig = {
  uuid: 'alexandria',
  modelUrl: AvatarOptions.Greg,
  position: [0, 0, 0],
  animationUrl: ANIMATION_CLIPS['idle_loop'].path,
  visible: true
}
