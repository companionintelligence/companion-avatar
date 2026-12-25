import { afterEach, describe, expect, it, vi } from 'vitest'

import { inBay07 } from '../../../../services/llm/config/bay07'
import { setSelectedAvatarModel } from '../../avatar/avatarState'
import { sceneConfig } from '../../sceneTypes'
import { keepScene, openScene } from './openScene'

const usual = sceneConfig.environment

const visit = (address: string) => window.history.replaceState({}, '', address)
const app = () => vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
/** Close the app and open it again: the address is gone and what was stored is not. */
const relaunch = () => visit('/')

afterEach(() => {
  vi.unstubAllGlobals()
  visit('/')
  window.localStorage.clear()
})

describe('an app', () => {
  it('opens in the room it was left in, although a character was chosen before', () => {
    app()
    setSelectedAvatarModel('/assets/avatars/saved.glb')
    expect(openScene()?.id).toBe(usual)
    visit('/?env=kitchen')
    keepScene('kitchen')
    relaunch()
    expect(openScene()?.id).toBe('kitchen')
    visit('/?env=retrofutura')
    keepScene('retrofutura')
    relaunch()
    expect(inBay07()).toBe(true)
  })

  it('opens with a character that was chosen after the room', () => {
    app()
    visit('/?env=kitchen')
    keepScene('kitchen')
    setSelectedAvatarModel('/assets/avatars/saved.glb')
    // This page is still the kitchen.
    expect(openScene()?.id).toBe('kitchen')
    relaunch()
    expect(openScene()?.id).toBe(usual)
  })

  it('stays in the first room when a character is chosen in it', () => {
    app()
    expect(openScene()?.id).toBe('retrofutura')
    keepScene('retrofutura')
    setSelectedAvatarModel('/assets/avatars/saved.glb')
    expect(inBay07()).toBe(true)
  })

  it('keeps the rest of the address', () => {
    app()
    visit('/?webgpu=1#talk')
    keepScene('observatory')
    expect(window.location.search).toBe('?webgpu=1&env=observatory')
    expect(window.location.hash).toBe('#talk')
  })

  it('is not lost when a room was renamed or removed since', () => {
    app()
    window.localStorage.setItem('ci_avatar_scene', 'cellar')
    expect(openScene()?.id).toBe(usual)
  })
})

describe('a web page', () => {
  it('opens what its address names, or else the usual scene and never the last one', () => {
    visit('/?env=kitchen')
    keepScene('kitchen')
    expect(openScene()?.id).toBe('kitchen')
    visit('/')
    expect(openScene()?.id).toBe(usual)
    expect(window.localStorage.getItem('ci_avatar_scene')).toBeNull()
  })
})
