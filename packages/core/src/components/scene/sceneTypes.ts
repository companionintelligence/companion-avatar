import { ANIMATION_CLIPS } from "../../services/animation/config/animationClips"
import { AvatarOptions } from "./avatar/AvatarOptions"
import type { AvatarLightingPreset } from '../avatar/AvatarLightingRig'
import type { AvatarSizePreset } from '../avatar/avatarSizing'
import type { EnvironmentPreset } from "./environment/environmentTypes"

export interface SceneConfig {
  near: number
  far: number
  background?: number
  enableAxes?: boolean
  roomLighting?: boolean
  /** Which built environment surrounds the avatar. Left out, it is 'none': the plain studio. */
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

/** What the web app opens on: the mainframe hall. The phone and desktop apps show June in Bay 07 first (`inBay07`). */
export const sceneConfig: SceneConfig = {
  near: 0.1,
  far: 100,
  background: 0x1a1a1a,
  roomLighting: true,
  environment: 'datacenter-1970s'
}

/** The scene outside June's Bay 07 (`inBay07`): the mainframe hall, or the plain studio where the address says ?env=none. */
export const sceneInAddress = (): SceneConfig =>
  new URLSearchParams(location.search).get('env') === 'none' ? { ...sceneConfig, environment: 'none' } : sceneConfig

export const defaultAvatarConfig: AvatarConfig = {
  uuid: 'alexandria',
  modelUrl: AvatarOptions.Greg,
  position: [0, 0, 0],
  animationUrl: ANIMATION_CLIPS['idle_loop'].path,
  visible: true
}
