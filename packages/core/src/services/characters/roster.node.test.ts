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

  it('shows the renamed people and no retired model or remote preset', () => {
    const roster = ROSTER.flatMap(({ avatars }) => avatars)
    const names = new Map(roster.map(({ name, source }) => [name, source]))
    expect(names.get('Toby')).toBe('/assets/avatars/LiamCES2.hd.glb')
    expect(names.get('Trevor')).toBe('/assets/avatars/LiamCES.hd.glb')
    expect(names.get('Ashley')).toBe('/assets/avatars/25-1-3_CI_model_female_Shanee.hd.glb')
    const retired = [
      'Companion', 'Marco', 'Scout', 'Mira', 'Kenji', 'Devil', 'Polydancer',
      'Erik', 'Eric', 'Yuki', 'Rose', 'Liam', 'Liam in silver', 'Shanee'
    ]
    for (const name of retired) expect(names.has(name), name).toBe(false)
    expect(online).toEqual([])
    expect(roster.filter(({ source }) => source.includes('/rocketbox/'))).toHaveLength(115)
  })

  it('have a picture each, and no picture is left of one that is gone', () => {
    const folder = fileURLToPath(new URL('../../../../../assets/avatars/portraits-02/', import.meta.url))
    const pictures = own.map((source) => portraitOf(source)?.replace('/assets/avatars/portraits-02/', ''))
    expect(pictures.sort()).toEqual(readdirSync(folder).sort())
  })

  it('have none where the model is somebody else’s', () => {
    for (const source of [...online, 'https://example.com/me.glb', '/assets/avatars/mine.glb'])
      expect(portraitOf(source), source).toBeUndefined()
  })
})
