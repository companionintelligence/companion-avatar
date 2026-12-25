import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { forgetFile, holdModel, showModel } from './modelMemory'

/** A loaded model in outline, and what was freed of it. */
const loadModel = () => {
  const freed: string[] = []
  const picture = { width: 1, height: 1, close: () => freed.push('picture') }
  const [geometry, map] = [new THREE.BufferGeometry(), new THREE.Texture(picture as unknown as ImageBitmap)]
  const material = new THREE.MeshStandardMaterial({ map, emissiveMap: map.clone() })
  for (const [name, part] of Object.entries({ geometry, map, material })) part.addEventListener('dispose', () => freed.push(name))
  const model = new THREE.Group()
  model.add(new THREE.Group().add(new THREE.Mesh(geometry, material)))
  return { model, freed, forget: () => void freed.push('loader') }
}

const EVERYTHING = ['geometry', 'loader', 'map', 'material', 'picture']

describe('the memory of a model', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('is freed when another model takes its place, with its decoded pictures', () => {
    const { model, freed, forget } = loadModel()
    const release = holdModel('/a.glb', forget)
    showModel('/a.glb', model)
    vi.runAllTimers()
    expect(freed).toEqual([])
    release()
    vi.runAllTimers()
    expect(freed.sort()).toEqual(EVERYTHING)
  })

  it('is freed as well if the avatar was mounted before its model was marked as chosen', () => {
    const { model, freed, forget } = loadModel()
    showModel('/order.glb', model)
    holdModel('/order.glb', forget)()
    vi.runAllTimers()
    expect(freed.sort()).toEqual(EVERYTHING)
  })

  // three.js keeps the last picture of a shadow, and sent it again, closed, for the next avatar if that had no pictures
  it('leaves no texture that the graphics card would be sent again', () => {
    const { model, forget } = loadModel()
    const { material } = model.children[0].children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    for (const texture of [material.map!, material.emissiveMap!]) texture.needsUpdate = true
    showModel('/shadow.glb', model)
    holdModel('/shadow.glb', forget)()
    vi.runAllTimers()
    expect([material.map!.version, material.emissiveMap!.version]).toEqual([0, 0])
  })

  it('is let go by the loader when the model is left again while it loads', () => {
    const { freed, forget } = loadModel()
    holdModel('/slow.glb', forget)()
    vi.runAllTimers()
    expect(freed).toEqual(['loader'])
  })

  it('stays when the model is mounted again at once, as StrictMode does', () => {
    const { model, freed, forget } = loadModel()
    holdModel('/b.glb', forget)()
    const release = holdModel('/b.glb', forget)
    showModel('/b.glb', model)
    vi.runAllTimers()
    expect(freed).toEqual([])
    release()
    vi.runAllTimers()
    expect(freed.filter((part) => part === 'loader')).toHaveLength(1)
  })

  it('stays while a second avatar still shows the model', () => {
    const { model, freed, forget } = loadModel()
    const [first, second] = [holdModel('/c.glb', forget), holdModel('/c.glb', forget)]
    showModel('/c.glb', model)
    first()
    vi.runAllTimers()
    expect(freed).toEqual([])
    second()
    vi.runAllTimers()
    expect(freed.sort()).toEqual(EVERYTHING)
  })
})

describe('the file of a clip', () => {
  /** What the loader still holds of a file, as its raw bytes and the pieces unpacked from them. */
  const heldBy = ({ parser }: GLTF): unknown[] => {
    const { cache } = parser as unknown as { cache: { get: (key: string) => unknown } }
    return [...Object.values(parser.extensions), cache.get('buffer:0'), cache.get('bufferView:0'), cache.get('accessor:0')].filter(Boolean)
  }

  it('is let go once it is read, and the clip still has all its poses', async () => {
    const file = readFileSync(fileURLToPath(new URL('../../../../../../assets/animations/Agreeing.glb', import.meta.url)))
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const clip = await loader.parseAsync(new Uint8Array(file).buffer, '')
    const poses = () => clip.animations[0].tracks.map(({ name, values }) => [name, ...values])
    const [held, before] = [heldBy(clip), poses()]
    expect(held).not.toEqual([])
    forgetFile(clip)
    expect(heldBy(clip)).toEqual([])
    expect(poses()).toEqual(before)
  })
})
