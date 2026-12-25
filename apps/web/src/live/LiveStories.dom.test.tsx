import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { closeCrisisHelp } from '@ci-avatar/core'

// The 3D views need WebGL or WebGPU. The page works without them.
vi.mock('../../../../packages/core/src/components/scene/avatar/AvatarModel', () => ({ AvatarModel: () => null }))
vi.mock('./stage.mjs', () => ({ mount: () => Promise.resolve() }))

import { LiveStories } from './LiveStories'

beforeEach(() => {
  vi.stubGlobal(
    'AudioContext',
    class {
      resume = vi.fn()
      close = vi.fn()
    }
  )
  // No server either.
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
})

afterEach(() => {
  cleanup()
  closeCrisisHelp()
  vi.unstubAllGlobals()
})

test('says that an AI is answering, and where to find help when somebody says that they may hurt themselves', async () => {
  render(<LiveStories />)
  await screen.findByText('Ready')
  expect(screen.getAllByText('You are talking to an AI, not a person. It can be wrong.')).toHaveLength(1)

  const ask = (words: string) => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Question' }), { target: { value: words } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    return act(async () => {})
  }
  await ask('This traffic is killing me')
  expect(screen.queryByRole('link', { name: 'Call 988' })).toBeNull()
  await ask('I want to kill myself')
  expect(screen.getByRole('link', { name: 'Call 988' }).getAttribute('href')).toBe('tel:988')
})
