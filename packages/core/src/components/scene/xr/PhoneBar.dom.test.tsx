import type { XRStore } from '@react-three/xr'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { setStageStatus } from '../../../services/stage'
import { leaveRealRoom, realRoom, setRealRoom } from '../../../services/stage/realRoom'
import { PhoneBar } from './PhoneBar'

/** The store of a session that shows the page like this over the camera. */
function during(type?: 'screen' | 'floating') {
  const session = { domOverlayState: type && { type }, end: vi.fn(async () => {}) }
  const store = { subscribe: () => () => {}, getState: () => ({ session }) }
  return { session, store: store as unknown as XRStore }
}

/** Whether a tap here is for the floor behind the page. */
const falls = (on: Element) =>
  on.dispatchEvent(new Event('beforexrselect', { bubbles: true, cancelable: true }))

afterEach(() => {
  cleanup()
  leaveRealRoom()
  setStageStatus({ ready: false, busy: false })
})

it.each([undefined, 'floating'] as const)('stays away from an overlay that is %s', (type) => {
  render(<PhoneBar store={during(type).store} />)
  expect(screen.queryByRole('region')).toBeNull()
  expect(document.documentElement.dataset.overCamera).toBeUndefined()
})

it('keeps a tap on the page from the floor behind it, and lets any other through', () => {
  const { store } = during('screen')
  const { unmount } = render(
    <>
      <input aria-label="Message" />
      <p>Only words</p>
      <div data-private>
        <p role="alert">Numbers to call</p>
      </div>
      <div role="alertdialog">
        <p>What is sent</p>
      </div>
      <PhoneBar store={store} />
    </>
  )
  expect(document.documentElement.dataset.overCamera).toBe('')
  expect(falls(screen.getByRole('button', { name: 'Leave augmented reality' }))).toBe(false)
  expect(falls(screen.getByLabelText('Message'))).toBe(false)
  expect(falls(screen.getByText('Only words'))).toBe(true)
  // Somebody who scrolls these does not send the avatar for a walk.
  expect(falls(screen.getByRole('alert'))).toBe(false)
  expect(falls(screen.getByText('What is sent'))).toBe(false)
  unmount()
  expect(document.documentElement.dataset.overCamera).toBeUndefined()
})

it('has what the moment needs: a way out, a place, the old place, and a word to go on', () => {
  const { session, store } = during('screen')
  Object.assign(realRoom, { place: vi.fn(), keep: vi.fn(), resume: vi.fn() })
  render(<PhoneBar store={store} />)
  const names = () => screen.getAllByRole('button').map((button) => button.ariaLabel ?? button.textContent)

  act(() => setRealRoom({ state: 'placing', hint: 'Aim at the floor.' }))
  expect(screen.getByRole('status').textContent).toBe('Aim at the floor.')
  expect(names()).toEqual(['Leave augmented reality', 'Turn left', 'Turn right'])

  act(() => {
    setStageStatus({ ready: true })
    setRealRoom({ state: 'here', hint: '' })
  })
  expect(screen.getByRole('status').textContent).toMatch(/^Tap the floor/)
  fireEvent.click(screen.getByRole('button', { name: 'Choose a place' }))
  expect(realRoom.place).toHaveBeenCalled()

  act(() => setRealRoom({ state: 'placing' }))
  fireEvent.click(screen.getByRole('button', { name: 'Keep the old place' }))
  expect(realRoom.keep).toHaveBeenCalled()

  act(() => setRealRoom({ state: 'here', waiting: true }))
  fireEvent.click(screen.getByRole('button', { name: 'Keep going' }))
  expect(realRoom.resume).toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Leave augmented reality' }))
  expect(session.end).toHaveBeenCalled()
})
