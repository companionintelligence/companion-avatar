import { describe, expect, it } from 'vitest'

import { resolveAvatarSource } from '@ci-avatar/engine'

import { AvatarOptions } from './AvatarOptions'
import { CC0_AVATAR_SOURCES } from './cc0Avatars'

describe('CC0 avatar sources', () => {
  it('are named osa, link to Arweave, and never shadow a built-in name', () => {
    for (const [name, url] of Object.entries(CC0_AVATAR_SOURCES)) {
      expect(name).toMatch(/^osa: \S/)
      expect(url).toMatch(/^https:\/\/arweave\.net\/[A-Za-z0-9_-]{43}$/)
      expect(Object.keys(AvatarOptions)).not.toContain(name)
    }
  })

  it('does not resolve the retired online presets by name', () => {
    const catalog = { ...AvatarOptions, ...CC0_AVATAR_SOURCES }
    for (const name of ['osa: Devil', 'osa: Polydancer', 'osa: Rose'])
      expect(resolveAvatarSource(name, catalog).ok).toBe(false)
  })
})
