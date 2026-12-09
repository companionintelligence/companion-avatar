import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AvatarBoundary } from './AvatarBoundary'

const Broken = (): never => {
  throw new Error('Could not load https://example.invalid/missing.glb: Load failed')
}

afterEach(() => vi.restoreAllMocks())

describe('AvatarBoundary', () => {
  // The whole app used to unmount when a custom avatar address could not be loaded.
  it('keeps the rest of the page when an avatar fails, and says which one', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onFail = vi.fn()

    render(
      <>
        <p>the rest of the app</p>
        <AvatarBoundary source="https://example.invalid/missing.glb" onFail={onFail}>
          <Broken />
        </AvatarBoundary>
      </>
    )

    expect(screen.getByText('the rest of the app')).toBeInTheDocument()
    expect(onFail).toHaveBeenCalledExactlyOnceWith('https://example.invalid/missing.glb')
  })
})
