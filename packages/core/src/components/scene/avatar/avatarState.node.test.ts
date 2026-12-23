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

  it.each(['humgen-aria-01.vrm', 'humgen-aria-02.vrm'])('loads the new file for %s, which was replaced', async (file) => {
    expect(await startingSelection(`/assets/avatars/${file}`)).toBe(AvatarOptions.Aria)
  })

  it('loads the one that is left of two that were the same', async () => {
    const jack = '/assets/avatars/25-1-3_CI_model_male_Jack.glb'
    expect(await startingSelection(jack)).toBe(AvatarOptions.Noor)
  })

  it('keeps any other selection', async () => {
    expect(await startingSelection(AvatarOptions.Erik)).toBe(AvatarOptions.Erik)
    expect(await startingSelection('https://example.com/mine.vrm')).toBe('https://example.com/mine.vrm')
    expect(await startingSelection(null)).toBe(AvatarOptions.Greg)
  })
})
