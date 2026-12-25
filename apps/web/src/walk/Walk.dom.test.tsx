import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { closeCrisisHelp } from '@ci-avatar/core'

// The 3D views need WebGL or WebGPU. The page works without them.
vi.mock('../../../../packages/core/src/components/scene/avatar/AvatarModel', () => ({ AvatarModel: () => null }))
vi.mock('./engine', () => ({
  createWalk: () => Promise.resolve({ command: () => {}, enter: () => Promise.resolve() })
}))

import { Walk } from './Walk'

const NOTICE = 'You are talking to an AI, not a person. It can be wrong.'

/** What the server says about itself in the page. */
function served(name: string) {
  const meta = document.createElement('meta')
  meta.name = name
  document.head.append(meta)
}

beforeEach(() => {
  vi.stubGlobal(
    'AudioContext',
    class {
      resume = vi.fn()
      close = vi.fn()
    }
  )
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
})

afterEach(() => {
  cleanup()
  closeCrisisHelp()
  vi.unstubAllGlobals()
  document.head.querySelectorAll('meta').forEach((meta) => meta.remove())
})

test.each([
  ['avatar-live-stories', 1],
  ['avatar-walk-only', 0]
])('with %s, the line about the AI shows %i times, and the crisis card opens', async (name, lines) => {
  served(name)
  render(<Walk />)
  await act(async () => {})
  expect(screen.queryAllByText(NOTICE)).toHaveLength(lines)

  fireEvent.click(screen.getByRole('button', { name: 'More walk options' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Type a command' }), { target: { value: 'I want to die' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await act(async () => {})
  expect(screen.getByRole('link', { name: 'Call 988' }).getAttribute('href')).toBe('tel:988')
})

test('without a voice server nobody answers, and no line says so', async () => {
  render(<Walk />)
  await act(async () => {})
  expect(screen.queryByText(NOTICE)).toBeNull()
})
