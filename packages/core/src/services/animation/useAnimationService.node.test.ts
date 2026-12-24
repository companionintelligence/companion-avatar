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

  it('leaves the consumer loading VRMA with the Addons GLTFLoader and the VRMA plugin', () => {
    // AvatarModel's useExternalAnimations is the only VRMA loader. Importing it would pull the whole
    // renderer into this node run, so its source is checked for the loader it uses.
    const here = dirname(fileURLToPath(import.meta.url))
    const source = readFileSync(join(here, '../../components/scene/avatar/AvatarModel.tsx'), 'utf8')
    expect(source).toMatch(/import \{[^}]*\bGLTFLoader\b[^}]*\} from 'three\/examples\/jsm\/Addons\.js'/)
    // One useLoader call loads every clip path in the catalog, and the loader extension it is
    // given registers the VRMA plugin for a VRM catalog.
    expect(source).toMatch(/const pathsOf = [^\n]*\n[^\n]*Object\.values\(catalog\)\.map\(\(clip\) => clip\.path\)/)
    expect(source).toMatch(/const clipPaths = [^\n]*pathsOf\(catalog\)/)
    expect(source).toMatch(/class MotionLoader extends GLTFLoader/)
    expect(source).toMatch(/useLoader\(\s*MotionLoader\s*,\s*clipPaths\s*,\s*extendLoader\s*\)/)
    expect(source).toMatch(/const isVrmCatalog = Boolean\(vrm\)/)
    expect(source).toMatch(/const readMotion = \(parser[^)]*\) => new VRMAnimationLoaderPlugin\(parser\)/)
    expect(source).toMatch(/const extendLoader = useCallback\([^{}]*\{\s*if \(isVrmCatalog\) loader\.register\(readMotion\)/)
  })
})
