import { afterEach, expect, test, vi } from 'vitest'
import { RealRoomState, inRealRoom, leaveRealRoom, realRoom, setRealRoom } from './realRoom'

afterEach(leaveRealRoom)

test('publishes a change and nothing else, however often it is told', () => {
  const heard = vi.fn()
  const stop = RealRoomState.subscribe(heard)
  heard.mockClear()
  for (let frame = 0; frame < 5; frame++) setRealRoom({ state: 'looking', waiting: false })
  expect(heard).toHaveBeenCalledTimes(1)
  expect(RealRoomState.get()).toMatchObject({ state: 'looking', hint: '', waiting: false })
  stop()
})

test('forgets the room, and who answered for it, when the visitor leaves', () => {
  const place = vi.fn()
  Object.assign(realRoom, { place })
  setRealRoom({ state: 'here', waiting: true, stage: { things: [], seats: [] } })
  leaveRealRoom()
  realRoom.place()
  expect(place).not.toHaveBeenCalled()
  expect(RealRoomState.get()).toMatchObject({ state: 'off', waiting: false })
  expect(RealRoomState.get().stage.seats).toHaveLength(0)
})

test('counts as the visitor’s own room from the first look for a floor until they leave', () => {
  expect(inRealRoom()).toBe(false)
  for (const state of ['looking', 'placing', 'here', 'lost'] as const) {
    setRealRoom({ state })
    expect(inRealRoom()).toBe(true)
  }
  leaveRealRoom()
  expect(inRealRoom()).toBe(false)
})
