import { act, render } from '@testing-library/react'
import { Suspense } from 'react'
import { AnimationClip as Motion, Group } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { GLB_CLIPS, getIdleClip } from '../../../services/animation/config/animationClips'

// Parts of three ask for a graphics chip or a canvas when they are imported.
vi.mock('@pixiv/three-vrm/nodes', () => ({ MToonNodeMaterial: class {} }))
vi.mock('three/examples/jsm/Addons.js', () => import('three/addons/loaders/GLTFLoader.js'))

const load = vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => {})
const { AvatarModel, useExternalAnimations } = await import('./AvatarModel')
const { AvatarOptions } = await import('./AvatarOptions')
const { AvatarState, setSelectedAvatarModel } = await import('./avatarState')

afterEach(() => vi.restoreAllMocks())

describe('the motions of an avatar', () => {
  const [first, second] = Object.values(GLB_CLIPS)
  let motions: Motion[]
  const Avatar = () => {
    motions = useExternalAnimations(GLB_CLIPS)
    return null
  }

  // One file out of thirty-four used to keep the avatar away, and the page said nothing.
  it('are the ones that came, and what it stands in is the first of those', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    load.mockImplementation((path, onLoad, _, onError) => {
      if (path === first.path) onError!(new Error('404'))
      else onLoad({ animations: [new Motion('Armature|mixamo.com|Layer0')], scene: new Group() } as never)
    })
    await act(async () => render(<Suspense fallback={null} children={<Avatar />} />))
    expect(motions.map(({ name }) => name)).toEqual(
      Object.keys(GLB_CLIPS).filter((name) => name !== first.name)
    )
    expect(getIdleClip(GLB_CLIPS, motions)).toBe(second)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('an avatar that cannot be shown', () => {
  // Outside a canvas none can be, not even the usual one.
  it('gives way to the usual one, and where that fails too the page is told', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<AvatarModel />)
    act(() => setSelectedAvatarModel(AvatarOptions.Cara))
    expect(AvatarState.get()).toMatchObject({
      selectedModel: AvatarOptions.Greg,
      failedModel: AvatarOptions.Greg
    })
  })
})
