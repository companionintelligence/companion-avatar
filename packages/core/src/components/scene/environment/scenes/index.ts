import type { EnvironmentPreset } from '../environmentTypes'
import { bay07 } from './bay07'
import { researchLab } from './researchLab'
import type { SceneSpec } from './sceneSpec'
import { studio } from './studio'

export { avatarName, roomName, type SceneLook, type SceneSpec } from './sceneSpec'

/** Every scene, in the order the settings list them. A new one is a file here and a room in `rooms.tsx`. */
export const SCENES: readonly SceneSpec[] = [bay07, studio, researchLab]

const byId = new Map(SCENES.map((scene) => [scene.id, scene]))
export const sceneFor = (id: EnvironmentPreset | undefined): SceneSpec => byId.get(id ?? 'none') ?? studio

/** Older links and other spellings of a scene's id. */
const aliases: Record<string, EnvironmentPreset> = { datacenter1970s: 'datacenter-1970s', studio: 'none' }

/** The scene an address asks for with `?env=`, if it names one. */
export function sceneInUrl(search: string): EnvironmentPreset | undefined {
  const raw = new URLSearchParams(search).get('env')
  if (raw === null) return undefined
  const id = aliases[raw] ?? raw
  return byId.get(id as EnvironmentPreset)?.id
}
