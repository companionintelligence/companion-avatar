import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Box3, Texture, type Mesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/Addons.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { describe, expect, it } from 'vitest'

// The two files of the room that ship, loaded as DatacenterDiorama loads them, but with blank pictures
const FOLDER = fileURLToPath(new URL('../../../../../../assets/environments/', import.meta.url))
const load = (file: string) => {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  // The loader has a plugin of this name, which looks at WebP pictures and needs a browser for it
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: () => Promise.resolve(new Texture()) }))
  return loader.parseAsync(new Uint8Array(readFileSync(FOLDER + file)).buffer, '')
}

describe.each([
  ['machine-room-02.glb', 1.2],
  ['machine-room-02.small.glb', 0.7]
])('%s', (file, megabytes) => {
  it('has the parts that DatacenterDiorama moves, and is small enough for a first visit', async () => {
    expect(readFileSync(FOLDER + file).length / 1e6).toBeLessThan(megabytes)
    const { scene } = await load(file)
    const meshes: Mesh[] = []
    scene.traverse((node) => {
      if ((node as Mesh).isMesh) meshes.push(node as Mesh)
    })
    // Two reels on each of the six drives, next to each other in the file
    const reels = meshes.filter(({ name }) => name.startsWith('Reel'))
    expect(reels).toHaveLength(12)
    for (let i = 0; i < 12; i += 2) expect(Math.abs(reels[i].position.x - reels[i + 1].position.x)).toBeLessThan(0.5)
    const lamps = meshes.find(({ name }) => name === 'Lamps')!
    expect(lamps.geometry.attributes.color).toBeDefined()
    expect(lamps.geometry.attributes.uv1).toBeDefined()
    expect(lamps.geometry.attributes.position.count).toBe(4 * 260)
  })

  it('leaves the companion room to stand, and the camera a clear view of it', async () => {
    const { scene } = await load(file)
    scene.updateMatrixWorld(true)
    const box = new Box3()
    scene.traverse((node) => {
      const mesh = node as Mesh
      if (!mesh.isMesh) return
      const position = mesh.geometry.attributes.position
      const index = mesh.geometry.index!
      for (let t = 0; t < index.count; t += 3) {
        box.makeEmpty()
        for (let k = 0; k < 3; k++) box.expandByPoint(mesh.localToWorld(mesh.position.clone().fromBufferAttribute(position, index.getX(t + k))))
        const beside = box.min.x > 0.6 || box.max.x < -0.6
        const behind = box.max.z < -0.8 || box.min.z > 3
        const under = box.max.y < 0.02 || box.min.y > 2.2
        expect(beside || behind || under, `${mesh.name} ${t}`).toBe(true)
      }
    })
  })
})
