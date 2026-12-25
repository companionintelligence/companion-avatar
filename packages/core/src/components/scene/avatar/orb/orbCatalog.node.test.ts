import { describe, expect, it } from 'vitest'

import { resolveAvatarSource } from '@ci-avatar/engine'

import { AvatarOptions } from '../AvatarOptions'
import { CC0_AVATAR_SOURCES } from '../cc0Avatars'
import { ORB_BODIES } from './orbBodies'
import { GREEN_ORB_PALETTE, ORB_AVATAR_OPTIONS, isOrbAvatarSource, orbDesignFor } from './orbCatalog'

/** How light a tone is, from 0 for black to 1 for white (WCAG relative luminance). */
const lightness = (tone: string) => {
  expect(tone).toMatch(/^#[0-9a-f]{6}$/)
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(tone.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe('drawn avatars', () => {
  it('are orbs, each under a name that no model or CC0 avatar has', () => {
    expect(ORB_AVATAR_OPTIONS['Green Orb']).toBe('orb:green')
    for (const [name, source] of Object.entries(ORB_AVATAR_OPTIONS)) {
      expect(isOrbAvatarSource(source)).toBe(true)
      expect(Object.keys(AvatarOptions)).not.toContain(name)
      expect(Object.keys(CC0_AVATAR_SOURCES)).not.toContain(name)
    }
  })

  it('come in five designs, each with a body that is there', () => {
    const bodies = Object.values(ORB_AVATAR_OPTIONS).map((source) => orbDesignFor(source).body)
    expect(new Set(bodies)).toEqual(new Set(Object.keys(ORB_BODIES)))
    for (const body of bodies) expect(ORB_BODIES[body]).toBeDefined()
  })

  it('resolve by name through the catalog the Settings avatar box uses', () => {
    const catalog = { ...AvatarOptions, ...ORB_AVATAR_OPTIONS, ...CC0_AVATAR_SOURCES }
    expect(resolveAvatarSource('Green Orb', catalog)).toEqual({ ok: true, url: 'orb:green' })
  })

  it('are chosen by name: a typed orb: token is not a URL the box loads', () => {
    expect(resolveAvatarSource('orb:green', AvatarOptions)).toMatchObject({ ok: false, error: 'unsupported-protocol' })
  })

  it('tell an orb source from a model path or URL', () => {
    expect(isOrbAvatarSource('orb:green')).toBe(true)
    expect(isOrbAvatarSource(AvatarOptions.Greg)).toBe(false)
    expect(isOrbAvatarSource('https://example.com/orb:green.glb')).toBe(false)
    expect(isOrbAvatarSource('')).toBe(false)
    expect(isOrbAvatarSource(undefined)).toBe(false)
    expect(isOrbAvatarSource(null)).toBe(false)
  })

  it('draw in CI phthalo, and an unknown colour draws the green orb rather than nothing', () => {
    expect(GREEN_ORB_PALETTE.deep).toBe('#0a6358')
    expect(orbDesignFor('orb:green').palette).toBe(GREEN_ORB_PALETTE)
    expect(orbDesignFor('orb:mauve')).toBe(orbDesignFor('orb:green'))
    expect(orbDesignFor('orb:toString')).toBe(orbDesignFor('orb:green'))
  })

  it('climb from a dark tone to a nearly white one if they are orbs, each in colours of its own', () => {
    const orbs = Object.values(ORB_AVATAR_OPTIONS).map(orbDesignFor).filter(({ body }) => body === 'ball')
    expect(orbs.length).toBe(6)
    expect(new Set(orbs.map(({ palette }) => palette.mid)).size).toBe(orbs.length)
    for (const { palette } of orbs) {
      const { deep, mid, bright, hot } = palette
      const light = [deep, mid, bright, hot].map(lightness)
      expect(light, deep).toEqual([...light].sort((a, b) => a - b))
      expect(light[0], deep).toBeLessThan(0.15)
      expect(light[3], hot).toBeGreaterThan(0.8)
    }
  })
})
