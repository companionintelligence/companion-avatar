import { describe, expect, it } from 'vitest'

import { COMPANION_PALETTE } from './orbCatalog'
import { createOrbUniforms } from './orbUniforms'
import { TRAIL_LENGTH, VoiceTrail } from './voiceTrail'

const FRAME = 1 / 60

/** A trail that has listened to `level` (0..1, all bands) for some seconds. */
const listen = (trail: VoiceTrail, uniforms: ReturnType<typeof createOrbUniforms>, level: number, seconds: number) => {
  const row = uniforms.uSpectrum.value.image.data as Uint8Array
  for (let t = 0; t < seconds; t += FRAME) {
    row.fill(Math.round(255 * level))
    uniforms.uFlow.value += FRAME
    trail.update(uniforms, FRAME)
  }
}
/** What the trail holds of the whole voice at a flow phase, as the shader reads it. */
const at = (trail: VoiceTrail, phase: number): number => {
  const data = trail.texture.image.data as Uint8Array
  const columns = data.length / 4
  const column = Math.floor((phase / TRAIL_LENGTH) * columns)
  return data[(((column % columns) + columns) % columns) * 4 + 3] / 255
}

describe('VoiceTrail', () => {
  it('follows a voice up and lets it go in silence', () => {
    const uniforms = createOrbUniforms(COMPANION_PALETTE)
    const trail = new VoiceTrail()
    listen(trail, uniforms, 0, 0.2)
    expect([...trail.now]).toEqual([0, 0, 0, 0])
    listen(trail, uniforms, 0.7, 0.3)
    for (const level of trail.now) expect(level).toBeCloseTo(1, 1)
    listen(trail, uniforms, 0, 0.1)
    expect([...trail.now]).toEqual([0, 0, 0, 0])
  })

  it('raises the same light for a quiet voice as for a loud one, once it knows it', () => {
    const uniforms = createOrbUniforms(COMPANION_PALETTE)
    const trail = new VoiceTrail()
    listen(trail, uniforms, 0.3, 0.3)
    expect(trail.now[3]).toBeCloseTo(1, 1)
  })

  it('remembers when a word was said, and forgets it after one length', () => {
    const uniforms = createOrbUniforms(COMPANION_PALETTE)
    const trail = new VoiceTrail()
    listen(trail, uniforms, 0, 0.5)
    const word = uniforms.uFlow.value + 0.1
    listen(trail, uniforms, 0.7, 0.2)
    listen(trail, uniforms, 0, 0.8)
    expect(at(trail, word)).toBeGreaterThan(0.9)
    expect(at(trail, word + 0.5)).toBe(0)
    listen(trail, uniforms, 0, TRAIL_LENGTH)
    expect(at(trail, word)).toBe(0)
  })

  it('starts afresh when the phase starts again from 0', () => {
    const uniforms = createOrbUniforms(COMPANION_PALETTE)
    const trail = new VoiceTrail()
    uniforms.uFlow.value = 5000
    listen(trail, uniforms, 0.7, 0.1)
    uniforms.uFlow.value = 0
    listen(trail, uniforms, 0.7, 0.1)
    expect(at(trail, uniforms.uFlow.value)).toBeGreaterThan(0.9)
  })
})
