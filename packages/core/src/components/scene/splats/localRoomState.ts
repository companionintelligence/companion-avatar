import { createSimpleStore } from '@hexafield/simple-store'
import type { Splats } from './gaussian'

export const cameraDefaults = {
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  scale: 0,
  up: 'y' as 'y' | 'z' | '-y'
}

interface LocalRoom extends Readonly<typeof cameraDefaults> {
  data?: Splats
  loading?: boolean
  error?: string
}

/** Intentionally scoped to the current Studio page. No files or names in preferences or analytics. */
export const LocalRoomState = createSimpleStore<LocalRoom>({
  ...cameraDefaults
})
let generation = 0

export function restoreLocalRoom(room: LocalRoom = cameraDefaults) {
  generation++
  LocalRoomState.set({ ...room, loading: false })
}

export function clearLocalRoom() {
  restoreLocalRoom()
}

export async function openLocalRoom(file: File) {
  const request = ++generation
  LocalRoomState.set((previous) => ({
    ...previous,
    loading: true,
    error: undefined
  }))
  try {
    const { readSplats } = await import('./gaussian')
    const data = await readSplats(file)
    if (generation === request) LocalRoomState.set({ ...cameraDefaults, data })
  } catch (error) {
    const message =
      error instanceof Error && !(error instanceof DOMException)
        ? error.message
        : 'Unable to read this local capture.'
    if (generation === request)
      LocalRoomState.set((previous) => ({
        ...previous,
        error: message,
        loading: false
      }))
  }
}
