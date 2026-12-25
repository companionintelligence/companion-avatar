import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useHasWebGPU } from './useHasWebGPU'

const withAdapter = (adapter: object | null) => {
  const requestAdapter = vi.fn().mockResolvedValue(adapter)
  Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter } })
  return requestAdapter
}

describe('useHasWebGPU', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'gpu')
  })

  it('looks for an adapter when it is first asked to, and only then', async () => {
    const requestAdapter = withAdapter(null)
    const { result, rerender } = renderHook(({ ask }) => useHasWebGPU(ask), { initialProps: { ask: false } })
    expect(requestAdapter).not.toHaveBeenCalled()
    expect(result.current).toBe(true)

    rerender({ ask: true })
    await waitFor(() => expect(result.current).toBe(false))
    // As when Settings is closed and opened again.
    rerender({ ask: false })
    rerender({ ask: true })
    expect(requestAdapter).toHaveBeenCalledOnce()
    expect(result.current).toBe(false)
  })

  it('says yes when there is an adapter, and no when the browser has no WebGPU', async () => {
    const requestAdapter = withAdapter({})
    const found = renderHook(() => useHasWebGPU())
    await waitFor(() => expect(requestAdapter).toHaveBeenCalled())
    expect(found.result.current).toBe(true)

    Reflect.deleteProperty(navigator, 'gpu')
    const none = renderHook(() => useHasWebGPU())
    await waitFor(() => expect(none.result.current).toBe(false))
  })
})
