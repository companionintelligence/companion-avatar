import { describe, expect, it } from 'vitest'

import { AvatarOptions } from '../../components/scene/avatar/AvatarOptions'
import { CAST, ROSTER, characterFor, characterName } from '.'

describe('the cast', () => {
  it('are avatars the app has, each playing one part', () => {
    const sources = Object.values(AvatarOptions) as string[]
    for (const { source, name } of CAST) expect(sources, name).toContain(source)
    for (const key of ['id', 'source', 'name'] as const)
      expect(new Set(CAST.map((character) => character[key])).size).toBe(CAST.length)
  })

  it('have names that are told apart when they are said', () => {
    const names = ROSTER.flatMap(({ avatars }) => avatars.map(({ name }) => name.toLowerCase()))
    expect(new Set(names).size).toBe(names.length)
    for (const { name } of CAST) {
      expect(name).toMatch(/^[A-Z][a-z]+$/)
      // "Companion Mark" is called by both its words, or not at all.
      const alike = names.filter((other) => !other.includes(' ') && other.startsWith(name.toLowerCase()))
      expect(alike).toEqual([name.toLowerCase()])
    }
  })

  it('stay who they are in other clothes', () => {
    const changing = CAST.filter(({ outfits }) => outfits)
    expect(changing.length).toBeGreaterThan(0)
    for (const character of changing) {
      const [first, ...others] = character.outfits!.map(({ source }) => source)
      expect(first, character.name).toBe(character.source)
      expect(others.length, character.name).toBeGreaterThan(0)
      for (const source of others) expect(characterFor(source)).toBe(character)
    }
  })

  it('give their name to their avatar, and the rest keep their own', () => {
    expect(characterName(AvatarOptions['Rocketbox Female 07'])).toBe('June')
    expect(characterName(AvatarOptions.Aria)).toBe('Aria')
    expect(characterName('orb:violet')).toBe('Violet Orb')
    // As files are called: "RPM Mixamo T-Pose", "Unbranded Woman Short Hair".
    for (const { avatars } of ROSTER)
      for (const { name } of avatars) expect(name).not.toMatch(/RPM|CES|T-Pose|\b(Boy|Man|Woman|Person|Hair)\b/)
    expect(characterName('https://example.com/me.vrm')).toBeUndefined()
    expect(characterFor(null)).toBeUndefined()
  })
})
