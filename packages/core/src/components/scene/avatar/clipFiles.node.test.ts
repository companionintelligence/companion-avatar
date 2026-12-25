import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GLB_CLIPS, ROCKETBOX_FEMALE_CLIPS, VRMA_CLIPS } from '../../../services/animation/config/animationClips'
import { forgetFailedClips, loadClipFile } from './clipFiles'

const PUBLIC = fileURLToPath(new URL('../../../../../../', import.meta.url))

describe('the files of the clips', () => {
  const asked: string[] = []
  let online = true

  beforeEach(() => {
    asked.length = 0
    online = true
    // Node has no page address to resolve these paths against
    vi.stubGlobal('Request', class { constructor(readonly url: string) {} })
    vi.stubGlobal('fetch', async ({ url }: { url: string }) => {
      asked.push(url)
      if (!online) throw new TypeError('Failed to fetch')
      return { status: 200, arrayBuffer: async () => new Uint8Array(readFileSync(PUBLIC + url)).buffer }
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('gives a VRMA clip as the animation a VRM can take', async () => {
    const { userData } = await loadClipFile(VRMA_CLIPS.idle_loop.path)
    expect(userData.vrmAnimations).toHaveLength(1)
    expect(userData.vrmAnimations[0].humanoidTracks.rotation.size).toBeGreaterThan(10)
  })

  it('gives a GLB clip with the joints it was recorded on, also from a packed set', async () => {
    const { animations, scene } = await loadClipFile(GLB_CLIPS['idle-stable'].path)
    expect(animations).toHaveLength(1)
    expect(scene.getObjectByName('mixamorigHips')).toBeDefined()

    const { path, fileAnimation } = ROCKETBOX_FEMALE_CLIPS['rocketbox-female-idle']
    const set = await loadClipFile(path)
    expect(set.animations.map(({ name }) => name)).toContain(fileAnimation)
  })

  it('asks for a file right away, and reads it when it is its turn', async () => {
    const { path } = GLB_CLIPS.Salute
    let myTurn = () => {}
    let isRead = false
    const file = loadClipFile(path, () => new Promise<void>((go) => (myTurn = go)))
    void file.then(() => (isRead = true))
    expect(asked).toEqual([path])
    await new Promise((go) => setTimeout(go, 50))
    expect(isRead).toBe(false)
    myTurn()
    await expect(file).resolves.toMatchObject({ animations: [expect.anything()] })
  })

  it('asks for a file once, however many need it', async () => {
    const { path } = GLB_CLIPS.Waving
    const [first, second] = [loadClipFile(path), loadClipFile(path)]
    expect(second).toBe(first)
    await first
    expect(loadClipFile(path)).toBe(first)
    expect(asked).toEqual([path])
  })

  it('stays failed for the avatar that waits for it, and is asked for again by the next', async () => {
    const { path } = GLB_CLIPS.bow
    online = false
    const waitedFor = loadClipFile(path)
    await expect(waitedFor).rejects.toThrow()
    // React asks again when it is told of the failure. Another request here would go on for ever.
    expect(loadClipFile(path)).toBe(waitedFor)
    expect(asked).toEqual([path])

    online = true
    forgetFailedClips()
    await expect(loadClipFile(path)).resolves.toMatchObject({ animations: [expect.anything()] })
    expect(asked).toEqual([path, path])
  })
})
