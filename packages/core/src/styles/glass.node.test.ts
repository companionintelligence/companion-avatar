import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const CORE = fileURLToPath(new URL('..', import.meta.url))
const WEB = fileURLToPath(new URL('../../../../apps/web/src/', import.meta.url))
const BLUR = /backdrop-?filter['"]?\s*:\s*([^,;\n}]+)/gi

const sources = [CORE, WEB].flatMap((folder) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(tsx?|css)$/.test(file) && !/\.(test|stories)\./.test(file))
    .map((file) => ({ file, text: readFileSync(folder + file, 'utf8') }))
)

describe('panels over the scene', () => {
  // The browser blurs again in every frame, since the scene behind a panel never stands still.
  it('have no blur of their own, only the two that globals.css can switch off', () => {
    const own = sources.flatMap(({ file, text }) =>
      [...text.matchAll(BLUR)].map(([, value]) => `${file}: ${value.replaceAll(/['"]/g, '').trim()}`).filter((use) => !/: var\(--xr-(rail|scrim)-filter\)$/.test(use))
    )
    expect(own).toEqual([])
  })

  it('are blurred only where there is a mouse, never on a phone or a tablet', () => {
    const css = sources.find(({ file }) => file.endsWith('globals.css'))!.text
    const [everywhere, computers] = css.split('@media (hover: hover) and (pointer: fine)')
    for (const name of ['--xr-rail-filter', '--xr-scrim-filter']) {
      expect(everywhere).toContain(`${name}: none;`)
      expect(computers).toMatch(new RegExp(`${name}: blur\\(`))
    }
  })
})
