import { useProgress } from '@react-three/drei'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AVATAR_SELECTION_STORAGE_KEY, AvatarState } from './avatar/avatarState'
import { Scene3DNotice } from './Scene3DNotice'

const files = (state: { active?: boolean; errors?: string[] }) => act(() => useProgress.setState(state))
const later = () => act(() => vi.advanceTimersByTime(2000))
const model = AvatarState.get().selectedModel

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  files({ active: false, errors: [] })
  act(() => AvatarState.set((state) => ({ ...state, selectedModel: model, failedModel: null })))
  vi.useRealTimers()
})

it('says that the scene is loading only when that takes a while', () => {
  render(<Scene3DNotice lost={false} />)
  files({ active: true })
  expect(screen.queryByRole('status')).toBeNull()
  later()
  expect(screen.getByRole('status')).toBeTruthy()
  files({ active: false })
  expect(screen.queryByRole('status')).toBeNull()
})

it('tells a room that did not come from an avatar that did not, and offers to try again', () => {
  render(<Scene3DNotice lost={false} />)
  files({ errors: ['/assets/environments/studio_small_03_1k.hdr', '/assets/animations/wave.glb'] })
  expect(screen.queryByRole('alert')).toBeNull()
  files({ errors: ['/assets/environments/kitchen.glb'] })
  expect(screen.getByRole('alert').textContent).toContain('room')
  act(() => AvatarState.set((state) => ({ ...state, failedModel: model })))
  expect(screen.getByRole('alert').textContent).toContain('The avatar')
  expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy()
})

it('says when somebody else stands in for the avatar that was asked for', () => {
  render(<Scene3DNotice lost={false} />)
  files({ errors: ['/mine.glb'] })
  expect(screen.queryByRole('alert')).toBeNull()
  act(() => AvatarState.set((state) => ({ ...state, failedModel: '/mine.glb' })))
  expect(screen.getByRole('alert')).toBeTruthy()
})

it.each([
  ['the one that failed', '/mine.glb', null],
  ['somebody else, whose place the host of a scene had', '/other.glb', '/other.glb']
])('settles for the stand-in at OK, with %s stored', (_, stored, left) => {
  localStorage.setItem(AVATAR_SELECTION_STORAGE_KEY, stored)
  render(<Scene3DNotice lost={false} />)
  act(() => AvatarState.set((state) => ({ ...state, failedModel: '/mine.glb' })))
  fireEvent.click(screen.getByRole('button', { name: 'OK' }))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(AvatarState.get().selectedModel).toBe(model)
  expect(localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)).toBe(left)
  localStorage.clear()
})

it('gives the focus back to what had it, when OK takes the notice away', () => {
  render(
    <>
      <button>Choose another</button>
      <Scene3DNotice lost={false} />
    </>
  )
  const button = (name: string) => screen.getByRole('button', { name })
  act(() => AvatarState.set((state) => ({ ...state, failedModel: '/mine.glb' })))
  // The Tab key comes to OK by way of Reload, which goes too.
  for (const name of ['Choose another', 'Reload', 'OK']) button(name).focus()
  fireEvent.click(button('OK'))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(button('Choose another')).toHaveFocus()
})

it('has nothing to say about an avatar that came at the second try', () => {
  render(<Scene3DNotice lost={false} />)
  files({ errors: ['/mine.glb'] })
  act(() => AvatarState.set((state) => ({ ...state, selectedModel: '/mine.glb', failedModel: null })))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('waits a moment for the graphics to come back before it calls the view stopped', () => {
  const { rerender } = render(<Scene3DNotice lost />)
  expect(screen.queryByRole('alert')).toBeNull()
  later()
  expect(screen.getByRole('alert')).toBeTruthy()
  rerender(<Scene3DNotice lost={false} />)
  expect(screen.queryByRole('alert')).toBeNull()
})
