import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { closeCrisisHelp, offerCrisisHelp } from '@ci-avatar/core'

// The 3D view needs WebGL or WebGPU. The card works without it.
vi.mock('../../../packages/core/src/components/scene/avatar/AvatarModel', () => ({ AvatarModel: () => null }))

import { HelpLayer } from '../src/HelpLayer'

afterEach(() => {
  cleanup()
  closeCrisisHelp()
  vi.restoreAllMocks()
})

it('gives the card that says where to find help a layer with a height, and only while it is open', async () => {
  // `enable-xr` belongs to WebSpatial. React alone does not know it and says so.
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { container } = render(<HelpLayer depth={72} />)
  expect(container.innerHTML).toBe('')

  act(() => offerCrisisHelp('I want to kill myself'))
  const layer = container.firstElementChild as HTMLElement
  expect(layer.style.height).toBe('24rem')
  expect(layer.style.getPropertyValue('--xr-back')).toBe('72')
  expect(layer.contains(screen.getByRole('link', { name: 'Call 988' }))).toBe(true)

  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(container.innerHTML).toBe('')
})
