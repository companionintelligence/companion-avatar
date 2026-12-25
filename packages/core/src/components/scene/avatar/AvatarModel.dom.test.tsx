import { act, render } from '@testing-library/react'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { afterEach, expect, it, vi } from 'vitest'

// Parts of three ask for a graphics chip or a canvas when they are imported.
vi.mock('@pixiv/three-vrm/nodes', () => ({ MToonNodeMaterial: class {} }))
vi.mock('three/examples/jsm/Addons.js', () => import('three/addons/loaders/GLTFLoader.js'))

vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => {})
const { AvatarModel } = await import('./AvatarModel')
const { AvatarOptions } = await import('./AvatarOptions')
const { AvatarState, setSelectedAvatarModel } = await import('./avatarState')

afterEach(() => vi.restoreAllMocks())

// Outside a canvas none can be shown, not even the usual one.
it('gives way to the usual avatar when it cannot be shown, and where that fails too the page is told', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<AvatarModel />)
  act(() => setSelectedAvatarModel(AvatarOptions.Cara))
  expect(AvatarState.get()).toMatchObject({
    selectedModel: AvatarOptions.Greg,
    failedModel: AvatarOptions.Greg
  })
})
