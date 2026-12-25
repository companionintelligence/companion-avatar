import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ROCKETBOX_FEMALE_CLIPS, ROCKETBOX_MALE_CLIPS } from '../../../services/animation/config/animationClips'
import { loadClipFile } from './clipFiles'
import { bodyClips } from './motionLibrary'

const PUBLIC = fileURLToPath(new URL('../../../../../../', import.meta.url))
const [women, men] = [ROCKETBOX_FEMALE_CLIPS['rocketbox-female-idle'].path, ROCKETBOX_MALE_CLIPS['rocketbox-male-idle'].path]

describe('the clips that an avatar walks with', () => {
  const asked: string[] = []
  let online = true

  beforeEach(() => {
    asked.length = 0
    online = true
    // Node has no page address to resolve these paths against
    vi.stubGlobal('Request', class { constructor(readonly url: string) {} })
    vi.stubGlobal('requestAnimationFrame', (drawn: () => void) => setTimeout(drawn))
    vi.stubGlobal('fetch', async ({ url }: { url: string }) => {
      asked.push(url)
      if (!online) throw new TypeError('Failed to fetch')
      return { status: 200, arrayBuffer: async () => new Uint8Array(readFileSync(PUBLIC + url)).buffer }
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('come from the file that the avatar stands and talks with, which is fetched once', async () => {
    await loadClipFile(women)
    const [first, second] = [bodyClips(true), bodyClips(true)]
    expect(second).toBe(first)
    expect((await first)?.walk).toBeDefined()
    expect(asked).toEqual([women])
  })

  it('are asked for again after a failure', async () => {
    online = false
    await expect(bodyClips(false)).rejects.toThrow()
    online = true
    await expect(bodyClips(false)).resolves.toBeDefined()
    expect(asked).toEqual([men, men])
  })
})
