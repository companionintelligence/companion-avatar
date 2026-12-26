import type { EnvironmentPreset } from '../environmentTypes'
import { bay07 } from './bay07'
import { gaussianWorkshop } from './gaussianWorkshop'
import { kitchen } from './kitchen'
import { machineRoom } from './machineRoom'
import { museumScenes } from './museum'
import { observatory } from './observatory'
import { recordShop } from './recordShop'
import type { SceneSpec } from './sceneSpec'
import { studio } from './studio'
import { workshop } from './workshop'

export { avatarName, roomName, type SceneLook, type SceneSpec } from './sceneSpec'

/** Every scene, in the order the settings list them. A new one is a file here and a room in `scripts/rooms`. */
export const SCENES: readonly SceneSpec[] = [
  bay07,
  kitchen,
  workshop,
  observatory,
  recordShop,
  machineRoom,
  ...museumScenes,
  gaussianWorkshop,
  studio
]

const byId = new Map(SCENES.map((scene) => [scene.id, scene]))
export const sceneFor = (id: EnvironmentPreset | undefined): SceneSpec => byId.get(id ?? 'none') ?? studio

/** Older links and other spellings of a scene's id. */
const aliases: Record<string, EnvironmentPreset> = {
  datacenter1970s: 'datacenter-1970s',
  studio: 'none',
  museum: 'museum-1960s',
  ...Object.fromEntries(museumScenes.map(({ id }) => [id.slice(7), id]))
}

/** The scene an address asks for with `?env=`, if it names one. */
export function sceneInUrl(search: string): EnvironmentPreset | undefined {
  const raw = new URLSearchParams(search).get('env')?.toLowerCase()
  if (raw === undefined) return undefined
  const id = aliases[raw] ?? raw
  return byId.get(id as EnvironmentPreset)?.id
}
