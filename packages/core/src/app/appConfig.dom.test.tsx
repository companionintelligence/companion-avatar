import { act, renderHook } from '@testing-library/react'
import { startTransition, useEffect, useLayoutEffect, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppConfigState, initialAppConfig, useAppConfig } from './appConfig'

const turnMicOn = () => AppConfigState.set((prev) => ({ ...prev, microphone: true }))

afterEach(() => act(() => AppConfigState.set(initialAppConfig)))

describe('useAppConfig', () => {
  it('sees a change made once the page shows but before its first effects have run, as a quick tap does', () => {
    const { result } = renderHook(() => {
      useLayoutEffect(turnMicOn, [])
      return useAppConfig()
    })
    expect(result.current.microphone).toBe(true)
  })

  // React throws a render away when nothing it knows of has changed, but keeps what that render's effects depended on.
  // A render that saw the new setting that way left the microphone's effect with nothing to do, for good.
  it('runs the effects of a change also when something else renders the component before the change does', () => {
    const start = vi.fn()
    const { result } = renderHook(() => {
      const { microphone } = useAppConfig()
      const [, poll] = useState('idle')
      useEffect(() => {
        if (microphone) start()
      }, [microphone])
      return { microphone, poll }
    })
    act(() => {
      startTransition(turnMicOn)
      result.current.poll('idle')
    })
    expect(result.current.microphone).toBe(true)
    expect(start).toHaveBeenCalledTimes(1)
  })
})
