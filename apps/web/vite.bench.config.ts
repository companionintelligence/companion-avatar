import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { mergeConfig, type Plugin } from 'vite'

import base from './vite.config'
import { isFeminineAvatar, isRocketboxAvatar } from '../../packages/core/src/components/scene/avatar/AvatarOptions'
import { getAvatarCatalog } from '../../packages/core/src/services/animation/config/animationClips'
import { BENCH_AVATARS } from './src/bench/plan'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** The modules of the app that the test page swaps: which file imports what, and what it gets instead (src/bench/). */
const STAND_INS = [
  // The pixel ratio and the shadows that are being measured, in place of the app's choice for the device
  { file: '/packages/core/src/components/scene/Scene3D.tsx', imports: './rendering/useRendererConfig', instead: 'settings.ts' },
  // No pretend headset on localhost
  { file: '/packages/core/src/components/scene/Scene3D.tsx', imports: '../../config/nativeShell', instead: 'shell.ts' },
  // A voice without sound, which needs no tap
  { file: '/packages/core/src/services/useAgent.ts', imports: './tts/ttsService', instead: 'voice.ts' },
  // No welcome card over the scene
  { file: '/apps/web/src/App.tsx', imports: './lib/onboardingFlag', instead: 'shell.ts' }
]

/** The one file of public/ that the scene's surroundings show */
const LOGO = 'assets/2024_CI__Logo_Banner_Color.svg'

/** The files of /assets that the page asks for. The other avatars and rooms stay out. */
const MEDIA = [
  '/assets/environments/machine-room-01.glb',
  '/assets/environments/machine-room-01.small.glb',
  '/assets/avatars/drawn/hologram-01.bin',
  ...BENCH_AVATARS.map(({ source }) => source)
    .filter((source) => source.startsWith('/'))
    .flatMap((source) => [
      source,
      ...Object.values(getAvatarCatalog(source.endsWith('.vrm'), isFeminineAvatar(source), isRocketboxAvatar(source))).map(({ path }) => path)
    ])
]

function benchPage(): Plugin {
  const swapped = new Set<object>()
  return {
    name: 'ci-avatar-bench-page',
    enforce: 'pre',
    buildStart() {
      for (const path of new Set(MEDIA)) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source: readFileSync(here(`../..${path}`)) })
      }
      this.emitFile({ type: 'asset', fileName: LOGO, source: readFileSync(here(`public/${LOGO}`)) })
    },
    resolveId(source, importer) {
      const found = STAND_INS.find(({ file, imports }) => source === imports && importer?.endsWith(file))
      if (!found) return null
      swapped.add(found)
      return here(`./src/bench/${found.instead}`)
    },
    buildEnd(error) {
      const missing = STAND_INS.filter((one) => !swapped.has(one))
      if (!error && missing.length > 0) {
        throw new Error(`The test page would not measure the app: ${missing.map(({ file, imports }) => `${file} no longer imports ${imports}`).join(', ')}`)
      }
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        // The page of its folder, as a web server or a native app looks for it
        bundle['bench.html'].fileName = 'index.html'
      }
    }
  }
}

/**
 * Production build of the device test (bench.html), which tells how well the app runs on a real phone, tablet or computer:
 *
 *   pnpm --filter @ci-avatar/web build:bench
 *
 * It writes bench/dist, a folder that any web server can serve and that a native app can hold in place of the app's own web
 * files. It is not inside dist, because the native apps take in all of that folder.
 */
export default mergeConfig(base, {
  plugins: [benchPage()],
  define: { __BENCH_BUILD__: JSON.stringify(`${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`) },
  publicDir: false,
  build: {
    outDir: 'bench/dist',
    emptyOutDir: true,
    rollupOptions: {
      input: { bench: 'bench.html' }
    }
  }
})
