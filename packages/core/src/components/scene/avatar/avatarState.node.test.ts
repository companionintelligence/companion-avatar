import { afterEach, describe, expect, it, vi } from 'vitest'

import { AvatarOptions } from './AvatarOptions'
import retiredModels from './retiredModels.json'

/** The selection the app starts with when this is what the browser stored last time. */
const startingSelection = async (stored: string | null): Promise<string> => {
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: () => stored, setItem: () => {} })
  const { AvatarState } = await import('./avatarState')
  return AvatarState.get().selectedModel
}

/** What the catalogue named before scripts/rpm-hd.mjs and scripts/rocketbox-hd.mjs rebuilt the files. */
const FILES_BEFORE_THE_REBUILD = {
  Ash: '25-1-3_CI_model_female_Ash.glb',
  Cara: '25-1-3_CI_model_female_Cara.glb',
  Greg: '25-1-3_CI_model_male_Greg.glb',
  Brit: '25-1-3_CI_model_female_Brit.glb',
  Courtney: '25-1-3_CI_model_female_Courtney.glb',
  Toby: 'LiamCES2.glb',
  Noor: '25-1-3_CI_model_female_glasses_short_hair.glb',
  Trevor: 'LiamCES.glb',
  Ashley: '25-1-3_CI_model_female_Shanee.glb',
  Nia: 'rpm-mixamo-t-posed.glb',
  Brad: '25-1-3_CI_model_male_Brad.glb',
  Tess: 'unbranded-woman-short-hair.glb',
  'Rocketbox Female 01': 'rocketbox/Female_Adult_01.mid.glb',
  'Rocketbox Female 02': 'rocketbox/Female_Adult_02.mid.glb',
  'Rocketbox Female 04': 'rocketbox/Female_Adult_04.mid.glb',
  'Rocketbox Female 07': 'rocketbox/Female_Adult_07.mid.glb',
  'Rocketbox Female 09': 'rocketbox/Female_Adult_09.mid.glb',
  'Rocketbox Female 13': 'rocketbox/Female_Adult_13.mid.glb',
  'Rocketbox Male 01': 'rocketbox/Male_Adult_01.mid.glb',
  'Rocketbox Male 05': 'rocketbox/Male_Adult_05.mid.glb',
  'Rocketbox Male 04': 'rocketbox/Male_Adult_04.mid.glb',
  'Rocketbox Male 07': 'rocketbox/Male_Adult_07.mid.glb',
  'Rocketbox Male 09': 'rocketbox/Male_Adult_09.mid.glb',
  'Rocketbox Male 13': 'rocketbox/Male_Adult_13.mid.glb'
}

describe('avatarState: the stored avatar selection', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each(['humgen-aria-01.vrm', 'humgen-aria-02.vrm'])('loads the present Aria for %s', async (file) => {
    expect(await startingSelection(`/assets/avatars/${file}`)).toBe(AvatarOptions.Aria)
  })

  it.each(['.glb', '.hd.glb'])('loads the one that is left of two that were the same (%s)', async (ending) => {
    const jack = `/assets/avatars/25-1-3_CI_model_male_Jack${ending}`
    expect(await startingSelection(jack)).toBe(AvatarOptions.Noor)
  })

  it.each(Object.entries(FILES_BEFORE_THE_REBUILD))('loads the rebuilt %s for the old file', async (name, file) => {
    const rebuilt = AvatarOptions[name as keyof typeof AvatarOptions]
    expect(rebuilt).toMatch(/\.hd\.glb$/)
    expect(await startingSelection(`/assets/avatars/${file}`)).toBe(rebuilt)
  })

  const retired = [...retiredModels.fixtures.map((file) => '/assets/' + file), ...retiredModels.remote]
  it.each(retired)('opens Greg for retired model %s', async (file) => {
    expect(await startingSelection(file)).toBe(AvatarOptions.Greg)
  })

  it('preserves renamed people and unrelated custom URLs', async () => {
    for (const person of [AvatarOptions.Toby, AvatarOptions.Ashley, AvatarOptions.Trevor, AvatarOptions.Lena])
      expect(await startingSelection(person)).toBe(person)
    expect(await startingSelection('https://example.com/mine.vrm')).toBe('https://example.com/mine.vrm')
    expect(await startingSelection(null)).toBe(AvatarOptions.Greg)
  })
})

it('keeps local portraits session-only even if an old selection points at a missing portrait', async () => {
  expect(await startingSelection('orb:local-5')).toBe(AvatarOptions.Greg)
  const { setSelectedAvatarModel, AvatarState } = await import('./avatarState')
  const setItem = vi.fn()
  vi.stubGlobal('localStorage', { setItem })
  setSelectedAvatarModel('orb:local-1')
  expect(AvatarState.get().selectedModel).toBe('orb:local-1')
  expect(setItem).not.toHaveBeenCalled()
})
