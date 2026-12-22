import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { sceneFor } from '@ci-avatar/core/components/scene/environment/scenes'
import { SpatialGuide } from '../src/SpatialGuide'

afterEach(cleanup)
const byName = (name: string) => screen.getByRole('button', { name })
const base = () => ({
  scene: sceneFor('retrofutura'),
  host: 'June',
  scripted: true,
  ask: vi.fn(),
  framing: 'room' as const,
  changeView: vi.fn()
})

describe('Bay 07 spatial controls', () => {
  it('separates pointer and keyboard framing from topic requests', async () => {
    const user = userEvent.setup()
    const props = base()
    render(<SpatialGuide {...props} />)
    expect(byName('Room').getAttribute('aria-pressed')).toBe('true')
    await user.click(byName('Full body'))
    byName('Portrait').focus()
    await user.keyboard('{Enter}')
    expect(props.changeView.mock.calls).toEqual([['full'], ['upper']])
    expect(props.ask).not.toHaveBeenCalled()
    await user.click(byName('Tape drives'))
    await user.click(byName('Green screen'))
    expect(props.ask.mock.calls).toEqual([['Show me the tape drives'], ['What is on the green screen?']])
  })
  it('reveals the pinch instructions without starting audio or changing the camera', async () => {
    const user = userEvent.setup()
    const props = base()
    render(<SpatialGuide {...props} />)
    const help = byName('How to interact')
    expect(help.getAttribute('aria-expanded')).toBe('false')
    await user.click(help)
    expect(help.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Look and pinch').closest('[hidden]')).toBeNull()
    expect(props.ask).not.toHaveBeenCalled()
    expect(props.changeView).not.toHaveBeenCalled()
  })
  it('allows stopping or replaying a recording without a new request', async () => {
    const user = userEvent.setup()
    const props = base()
    const run = vi.fn()
    const { rerender } = render(<SpatialGuide {...props} playback={{ action: 'Stop', run }} />)
    await user.click(byName('Tape drives'))
    await user.click(byName('Stop audio'))
    rerender(<SpatialGuide {...props} playback={{ action: 'Replay', run }} />)
    await user.click(byName('Replay answer'))
    expect(run).toHaveBeenCalledTimes(2)
    expect(props.ask).not.toHaveBeenCalled()
  })
  it('provides a separate discard action while recording', async () => {
    const props = base()
    const talk = { stage: 'recording' as const, label: 'Send', toggle: vi.fn(), cancel: vi.fn() }
    render(<SpatialGuide {...props} scripted={false} talk={talk} />)
    expect(screen.queryByRole('button', { name: 'Tape drives' })).toBeNull()
    expect(byName('Send').getAttribute('aria-pressed')).toBe('true')
    await userEvent.click(byName('Discard'))
    expect(talk.cancel).toHaveBeenCalledOnce()
    expect(talk.toggle).not.toHaveBeenCalled()
    expect(props.ask).not.toHaveBeenCalled()
  })
})
