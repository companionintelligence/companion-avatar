import { ShaderChunk } from 'three'
import { describe, expect, it } from 'vitest'

import { installSoftShadows } from './softShadows'
import { installToneCurve } from './toneCurve'

// Both rewrite a piece of three's own shader text, so a new three can leave them without anything to rewrite.
const chunks = ShaderChunk as Record<string, string>

describe('installSoftShadows', () => {
  it('reads a flat shadow map at 12 places instead of five, and only changes the text once', () => {
    const five = 'shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius'
    expect(chunks.shadowmap_pars_fragment).toContain(five)
    installSoftShadows()
    const after = chunks.shadowmap_pars_fragment
    expect(after).toContain('shadowCoord.xy + vogelDiskSample( i, 12, phi ) * radius')
    expect(after).not.toContain(five)
    installSoftShadows()
    expect(chunks.shadowmap_pars_fragment).toBe(after)
  })

  it('says so when three no longer has the text', () => {
    const text = chunks.shadowmap_pars_fragment
    chunks.shadowmap_pars_fragment = 'float getShadow() { return 1.0; }'
    expect(installSoftShadows).toThrow('five places')
    chunks.shadowmap_pars_fragment = text
  })
})

describe('installToneCurve', () => {
  it('fills the place three leaves for a curve, once', () => {
    installToneCurve()
    const after = chunks.tonemapping_pars_fragment
    expect(after).toContain('mix( color / peak * c.a, c.rgb, 0.4 )')
    expect(after.match(/vec3 CustomToneMapping\(/g)).toHaveLength(1)
    installToneCurve()
    expect(chunks.tonemapping_pars_fragment).toBe(after)
  })

  it('says so when three no longer has the place', () => {
    const text = chunks.tonemapping_pars_fragment
    chunks.tonemapping_pars_fragment = ''
    expect(installToneCurve).toThrow('CustomToneMapping')
    chunks.tonemapping_pars_fragment = text
  })
})
