import { afterEach, describe, expect, it, vi } from 'vitest'

import { AvatarOptions } from './AvatarOptions'

/** The selection the app starts with when this is what the browser stored last time. */
const startingSelection = async (stored: string | null): Promise<string> => {
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: () => stored, setItem: () => {} })
  const { AvatarState } = await import('./avatarState')
  return AvatarState.get().selectedModel
}

describe('avatarState: the stored avatar selection', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the new file for one that was replaced', async () => {
    expect(await startingSelection('/assets/avatars/humgen-aria-01.vrm')).toBe(AvatarOptions.Aria)
  })

  it('keeps any other selection', async () => {
    expect(await startingSelection(AvatarOptions.Erik)).toBe(AvatarOptions.Erik)
    expect(await startingSelection('https://example.com/mine.vrm')).toBe('https://example.com/mine.vrm')
    expect(await startingSelection(null)).toBe(AvatarOptions.Greg)
  })
})
