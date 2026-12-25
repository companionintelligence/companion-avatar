import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useContextReturns } from './useContextReturns'

const canvas = document.createElement('canvas')
vi.mock('@react-three/fiber', () => ({ useThree: (pick: (state: unknown) => unknown) => pick({ gl: { domElement: canvas } }) }))

describe('useContextReturns', () => {
  it('counts each time the graphics context comes back, and not that it went', () => {
    const { result, unmount } = renderHook(useContextReturns)
    expect(result.current).toBe(0)
    act(() => void canvas.dispatchEvent(new Event('webglcontextlost')))
    expect(result.current).toBe(0)
    act(() => void canvas.dispatchEvent(new Event('webglcontextrestored')))
    act(() => void canvas.dispatchEvent(new Event('webglcontextrestored')))
    expect(result.current).toBe(2)
    unmount()
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    expect(result.current).toBe(2)
  })
})
