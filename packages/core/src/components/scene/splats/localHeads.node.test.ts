import { readFileSync } from 'node:fs'
import { headFiles } from '../avatar/orb/bodies/headFiles'
import { orbDesignFor } from '../avatar/orb/orbCatalog'
import { decodeSplats } from './gaussian'
import { describe, expect, it } from 'vitest'
import { importHeads, localHeads, readExpressions } from './localHeads'

const vertex = new Uint8Array(32)
vertex.set([80, 120, 220, 255, 255, 128, 128, 128], 24)
const pair = (name: string) => [
  new File([vertex], name + '.splat'),
  new File([new Float32Array([0, -0.01, 0, 0, 0, 0, 0.005, 0, 0])], name + '.face')
]

describe('local neural heads', () => {
  it('pairs files independent of their order without storing their paths in a model id', async () => {
    const [first, second] = pair('First')
    const imported = await importHeads([second, ...pair('Second'), first])
    expect(imported.map((head) => head.name)).toEqual(['First', 'Second'])
    expect(imported[0].data.count).toBe(1)
    expect(imported[0].deltas[1]).toBeCloseTo(-0.01)
    expect(imported[0].source).toMatch(/^orb:local-\d+$/)
    expect(imported[0].source).not.toBe(imported[1].source)
    expect(localHeads.get()).toEqual([])
  })

  it('rejects duplicates, orphaned files, mismatched lengths and unbounded inputs', async () => {
    const [one, two] = pair('First')
    for (const files of [
      [one],
      [one, one],
      [pair('Other')[0], two],
      [one, new File([new Float32Array(6)], 'First.face')],
      [new File([new Uint8Array(1_600_001)], 'First.splat'), two],
      ['a', 'b', 'c', 'd', 'e'].flatMap(pair)
    ])
      await expect(importHeads(files)).rejects.toThrow()
    expect(localHeads.get()).toEqual([])
  })

  it('rejects nonfinite movements and implausibly large facial motion before rendering', () => {
    for (const x of [Infinity, NaN, 0.251, -0.8]) {
      const offsets = new Float32Array(9)
      offsets[4] = x
      expect(() => readExpressions(offsets.buffer, 1)).toThrow()
    }
  })
})

const fromAsset = (file: string) =>
  Uint8Array.from(readFileSync(new URL('../../../../../..' + file, import.meta.url))).buffer

it.each([...headFiles])('decodes all splats and all three expression fields for %s', (source, files) => {
  expect(orbDesignFor(source).body).toBe('neural')
  const cloud = decodeSplats(fromAsset(files[0]), 'splat')
  expect(cloud.count).toBe(20018)
  const deltas = readExpressions(fromAsset(files[1]), cloud.count)
  const span = cloud.count * 3
  for (const index of [0, 1, 2]) {
    expect(deltas.subarray(index * span, (index + 1) * span).some(value => Math.abs(value) > 0.001)).toBe(true)
  }
})
