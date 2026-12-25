import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import {
  GLB_ALL_CLIPS,
  ROCKETBOX_FEMALE_CLIPS,
  ROCKETBOX_MALE_CLIPS,
  VRMA_CLIPS
} from '../packages/core/src/services/animation/config/animationClips.ts'
import { BEARING, GESTURES, WAITING } from '../packages/engine/src/motion/gestures.ts'
import { UNPLAYED } from './unplayed-clips.mjs'

const folder = fileURLToPath(new URL('../assets/animations', import.meta.url))
const files = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => !entry.isDirectory())
  .map((entry) => `${entry.parentPath}/${entry.name}`.slice(folder.length + 1).replaceAll('\\', '/'))
const played = new Set([
  ...[GLB_ALL_CLIPS, ROCKETBOX_FEMALE_CLIPS, ROCKETBOX_MALE_CLIPS, VRMA_CLIPS].flatMap((catalog) =>
    Object.values(catalog).map(({ path }) => path.replace('/assets/animations/', ''))
  ),
  // A cut without a file comes from the avatar's own Rocketbox set, which is in the catalogs.
  ...[...Object.values(GESTURES), ...Object.values(BEARING), WAITING].flat().flatMap(({ file }) => file ?? [])
])

describe('the animation files that stay out of the apps', () => {
  it('are the ones that no avatar plays, and all of them', () => {
    expect(files.filter((file) => !played.has(file)).sort()).toEqual([...UNPLAYED].sort())
  })

  it('are none that an avatar plays, and every one of those is there', () => {
    expect(UNPLAYED.filter((file) => played.has(file))).toEqual([])
    expect([...played].filter((file) => !files.includes(file))).toEqual([])
  })
})
