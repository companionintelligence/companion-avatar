import { useGLTF } from '@react-three/drei'
import { useLoader } from '@react-three/fiber'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

import './useAnimationService'

// Mock R3F and drei so any preload is observable and the node run makes no network request.
vi.mock('@react-three/fiber', () => ({
  useLoader: Object.assign(vi.fn(), { preload: vi.fn() })
}))
vi.mock('@react-three/drei', () => ({
  useGLTF: Object.assign(vi.fn(), { preload: vi.fn() })
}))

// T6: a module-scope useLoader.preload cached a failed fetch for the page lifetime and fetched each
// VRMA twice. Nothing may preload on import; the consumer loads each VRMA itself.
describe('useAnimationService runs no module-scope preload (T6)', () => {
  it('does not preload any VRMA on import', () => {
    expect(vi.mocked(useLoader.preload)).not.toHaveBeenCalled()
    expect(vi.mocked(useGLTF.preload)).not.toHaveBeenCalled()
  })

  // The consumer loads each clip through clipFiles.ts. Its tests cover the rest of T6 on the real files: VRMA is read with
  // the VRMA plugin, a file is fetched once, and one that failed is asked for again.
  it('leaves the consumer loading its clips through the one cache of clip files', () => {
    // Importing AvatarModel would pull the whole renderer into this node run, so its source is checked instead.
    const here = dirname(fileURLToPath(import.meta.url))
    const source = readFileSync(join(here, '../../components/scene/avatar/AvatarModel.tsx'), 'utf8')
    expect(source).toMatch(/use\(loadClipFile\(standing\.path\)\)/)
    expect(source).toMatch(/queueClips\(others, \{ load: loadClipFile, take: add \}\)/)
    expect(source).not.toMatch(/useLoader(\.preload)?\([^)]*\.vrma|VRMAnimationLoaderPlugin/)
  })
})
