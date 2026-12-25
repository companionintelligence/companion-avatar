import { createSimpleStore } from '@hexafield/simple-store'
import { emptyStage, type Stage } from '@ci-avatar/engine/walk'

/**
 * The visitor's own room, while the avatar stands in it: finding the floor, choosing a spot on it, and
 * carrying on after the headset or the phone has lost its place. The scene fills this in. Panels and pages
 * read it.
 */
export interface RealRoomStatus {
  /**
   * `off` outside augmented reality, `looking` for a floor, `placing` while the visitor chooses where the
   * avatar stands, `here` once it stands in the room, and `lost` while the device does not know where it
   * is.
   */
  state: 'off' | 'looking' | 'placing' | 'here' | 'lost'
  /** One short line for the visitor about what to do now, or nothing. */
  hint: string
  /** Whether an order was cut short by a loss, and waits for the visitor's word to go on. */
  waiting: boolean
  /** What there is for the avatar here: nothing of the scene's own, and any seat the device has named. */
  stage: Pick<Stage, 'things' | 'seats'>
}

const atRest: RealRoomStatus = { state: 'off', hint: '', waiting: false, stage: emptyStage }

export const RealRoomState = createSimpleStore<RealRoomStatus>({ ...atRest })

/** Whether the avatar is in the visitor's own room. Nothing of the scene is there to talk about. */
export const inRealRoom = (): boolean => RealRoomState.get().state !== 'off'

/** Whether the avatar has still to be given a place in the visitor's room. */
export const unplaced = (): boolean => ['looking', 'placing'].includes(RealRoomState.get().state)

/** Publish what changed. The scene calls this every frame, so an unchanged status must cost nothing. */
export function setRealRoom(change: Partial<RealRoomStatus>): void {
  const now = RealRoomState.get() as RealRoomStatus
  const keys = Object.keys(change) as (keyof RealRoomStatus)[]
  if (keys.some((key) => now[key] !== change[key])) RealRoomState.set({ ...now, ...change })
}

/** What the scene can be asked to do in the visitor's room. The scene fills these in while it is there. */
export interface RealRoom {
  /** Choose another spot. */
  place: () => void
  /** Leave the avatar where it stands after all. */
  keep: () => void
  /** Turn the avatar where it stands, radians, a growing angle to its left. */
  turn: (by: number) => void
  /** Go on with the order that a loss cut short. */
  resume: () => void
}

const nobody: RealRoom = { place() {}, keep() {}, turn() {}, resume() {} }
export const realRoom: RealRoom = { ...nobody }

/** The visitor is out of the room again. */
export function leaveRealRoom(): void {
  Object.assign(realRoom, nobody)
  setRealRoom(atRest)
}
