import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AvatarState, nobodyHere, setSelectedAvatarModel } from './avatar/avatarState'
import { WebGLGate } from './WebGLGate'

describe('WebGLGate', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows a WebGL unavailable message and skips its children when WebGL2 is missing', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const Child = vi.fn(() => <div>scene</div>)

    const { container } = render(
      <WebGLGate>
        <Child />
      </WebGLGate>
    )

    expect(container.textContent).toContain('WebGL unavailable')
    expect(container.querySelector('button')?.textContent).toContain('Reload app')
    expect(Child).not.toHaveBeenCalled()
  })

  it('tells the rest of the page that nobody can be shown, whoever is chosen', () => {
    const before = AvatarState.get()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    render(<WebGLGate>scene</WebGLGate>)
    expect(nobodyHere()).toBe(true)
    act(() => setSelectedAvatarModel('/another.glb'))
    expect(nobodyHere()).toBe(true)
    AvatarState.set(before)
  })

  it('renders its children when WebGL2 is available', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never)

    const { container } = render(
      <WebGLGate>
        <div>scene</div>
      </WebGLGate>
    )

    expect(container.textContent).toContain('scene')
    expect(container.textContent).not.toContain('WebGL unavailable')
  })

  it('keeps what breaks in the 3D view from taking the page with it', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Broken = () => {
      throw new Error('Could not load a model')
    }

    const { getByRole, getByText } = render(
      <>
        <WebGLGate>
          <Broken />
        </WebGLGate>
        <p>chat</p>
      </>
    )

    expect(getByText('chat')).toBeTruthy()
    expect(getByRole('button', { name: 'Reload app' })).toBeTruthy()
  })
})
