import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { AvatarOptions } from '../../components/scene/avatar/AvatarOptions'
import { CC0_AVATAR_SOURCES } from '../../components/scene/avatar/cc0Avatars'
import { ORB_AVATAR_OPTIONS } from '../../components/scene/avatar/orb/orbCatalog'
import { CAST, ROSTER, characterFor, portraitOf } from '.'

const own = [...Object.values(AvatarOptions), ...Object.values(ORB_AVATAR_OPTIONS)]
const online = Object.values(CC0_AVATAR_SOURCES)

describe('the avatars to choose from', () => {
  it('are all there are, each once, with other clothes only at their owner', () => {
    const clothes = own.filter((source) => (characterFor(source)?.source ?? source) !== source)
    const listed = ROSTER.flatMap(({ avatars }) => avatars.map(({ source }) => source))
    expect(listed.sort()).toEqual([...own, ...online].filter((source) => !clothes.includes(source)).sort())
    expect(clothes.sort()).toEqual(
      CAST.flatMap(({ outfits = [] }) => outfits.slice(1).map((each) => each.source)).sort()
    )
  })

  it('have a picture each, and no picture is left of one that is gone', () => {
    const folder = fileURLToPath(new URL('../../../../../assets/avatars/portraits-01/', import.meta.url))
    const pictures = own.map((source) => portraitOf(source)?.replace('/assets/avatars/portraits-01/', ''))
    expect(pictures.sort()).toEqual(readdirSync(folder).sort())
  })

  it('have none where the model is somebody else’s', () => {
    for (const source of [...online, 'https://example.com/me.glb', '/assets/avatars/mine.glb'])
      expect(portraitOf(source), source).toBeUndefined()
  })
})
