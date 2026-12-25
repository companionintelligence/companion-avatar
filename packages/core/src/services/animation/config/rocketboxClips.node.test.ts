import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { AvatarOptions, isRocketboxAvatar } from '../../../components/scene/avatar/AvatarOptions'
import {
  FEMININE_GLB_CLIPS,
  GLB_CLIPS,
  ROCKETBOX_FEMALE_CLIPS,
  ROCKETBOX_MALE_CLIPS,
  VRMA_CLIPS,
  getAvatarCatalog,
  getClipForTap,
  getGreetClip,
  getIdleClip,
  updateAnimationDurations
} from './animationClips'

const ASSETS = fileURLToPath(new URL('../../../../../../assets/', import.meta.url))

/** The names of the animations in a GLB file, read from its JSON chunk. */
const animationNames = (url: string): string[] => {
  const bytes = readFileSync(`${ASSETS}${url.slice('/assets/'.length)}`)
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as {
    animations?: Array<{ name?: string }>
  }
  return (json.animations ?? []).map((animation) => animation.name ?? '')
}

describe('Rocketbox clip catalogues', () => {
  it.each([
    ['female', ROCKETBOX_FEMALE_CLIPS],
    ['male', ROCKETBOX_MALE_CLIPS]
  ])('the %s set takes each clip from its file, by a name the file holds', (_set, catalog) => {
    for (const clip of Object.values(catalog)) {
      expect(existsSync(`${ASSETS}${clip.path.slice('/assets/'.length)}`), clip.path).toBe(true)
      expect(animationNames(clip.path), clip.name).toContain(clip.fileAnimation)
    }
  })

  it('serves the female and male sets from the files of their skeletons', () => {
    const [female] = Object.values(ROCKETBOX_FEMALE_CLIPS)
    const [male] = Object.values(ROCKETBOX_MALE_CLIPS)
    expect(female.path).toBe('/assets/animations/rocketbox/rocketbox-anims-female.glb')
    expect(male.path).toBe('/assets/animations/rocketbox/rocketbox-anims-male.glb')
  })

  it('chooses the set by the avatar family and its gender', () => {
    expect(getAvatarCatalog(false, true, true)).toBe(ROCKETBOX_FEMALE_CLIPS)
    expect(getAvatarCatalog(false, false, true)).toBe(ROCKETBOX_MALE_CLIPS)
    expect(getAvatarCatalog(false, true, false)).toBe(FEMININE_GLB_CLIPS)
    expect(getAvatarCatalog(false, false, false)).toBe(GLB_CLIPS)
  })

  it('idles and greets with the Rocketbox clips of the set', () => {
    expect(getIdleClip(ROCKETBOX_FEMALE_CLIPS).name).toBe('rocketbox-female-idle')
    expect(getIdleClip(ROCKETBOX_MALE_CLIPS).name).toBe('rocketbox-male-idle')
    expect(getGreetClip(ROCKETBOX_FEMALE_CLIPS).name).toBe('rocketbox-female-wave')
    expect(getGreetClip(ROCKETBOX_MALE_CLIPS).name).toBe('rocketbox-male-wave')
  })

  it('waves when it is tapped, because the set has no other gesture. The others answer with one of theirs', () => {
    expect(getClipForTap(ROCKETBOX_FEMALE_CLIPS)?.name).toBe('rocketbox-female-wave')
    expect(getClipForTap(ROCKETBOX_MALE_CLIPS)?.name).toBe('rocketbox-male-wave')
    expect(getClipForTap(VRMA_CLIPS)?.category).toBe('action')
    for (const catalog of [GLB_CLIPS, FEMININE_GLB_CLIPS]) expect(getClipForTap(catalog)?.category).toBe('gesture')
  })

  it('takes the durations of the Rocketbox clips from the loaded animations', () => {
    const idle = new THREE.AnimationClip('rocketbox-female-idle', 15.5)
    updateAnimationDurations([idle])
    expect(ROCKETBOX_FEMALE_CLIPS['rocketbox-female-idle'].duration).toBe(15500)
  })
})

describe('Rocketbox picker entries', () => {
  it('are the avatars in their folder, all of them', () => {
    const sources = Object.values(AvatarOptions).filter(isRocketboxAvatar)
    const files = readdirSync(`${ASSETS}avatars/rocketbox`).filter((file) => file.endsWith('.glb'))
    expect(sources.sort()).toEqual(files.map((file) => `/assets/avatars/rocketbox/${file}`).sort())
  })

  it('are told apart from the built-in avatars', () => {
    expect(isRocketboxAvatar(AvatarOptions.Greg)).toBe(false)
    expect(isRocketboxAvatar('/assets/avatars/rocketbox/Female_Adult_01.hd.glb')).toBe(true)
  })
})
