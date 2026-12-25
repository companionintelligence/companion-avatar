import { readFileSync } from 'node:fs'
import { Box3, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'

// Decode the shipped file with the same loader as the web client. Unity also
// looks up the spindles and the two finishes by these exact names.
const asset = new URL('../../../../../../assets/environments/bay07-01.glb', import.meta.url)
const bytes = Uint8Array.from(readFileSync(asset))
const { scene } = await new GLTFLoader().parseAsync(bytes.buffer, '')

it('keeps the spindles centered on independent local axes', () => {
  for (let i = 0; i < 12; i++) {
    const axle = scene.children.find(node => node.name === 'Axle' + i)
    const rotor = axle?.children[0]
    expect(rotor?.name).toBe('Rotor' + i)
    const flange = rotor?.children[0]
    if (!(flange instanceof Mesh)) throw new Error('Missing flange on reel ' + i)
    flange.geometry.computeBoundingBox()
    const bounds = flange.geometry.boundingBox
    expect(bounds.max.x).toBeCloseTo(-bounds.min.x, 3)
    expect(bounds.max.y).toBeCloseTo(-bounds.min.y, 3)
  }
})

it('keeps the room and glass in separate batches with baked lighting', () => {
  const finishes: string[] = []
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return
    expect(node.material).toBeInstanceOf(MeshBasicMaterial)
    expect(node.material.vertexColors).toBe(true)
    const { color, position } = node.geometry.attributes
    expect(color.count).toBe(position.count)
    expect(color.itemSize).toBe(4)
    expect(node.material.transparent).toBe(node.material.name === 'Bay_Glass')
    finishes.push(node.material.name)
  })
  expect(finishes.sort()).toEqual(['Bay_Glass', ...Array(13).fill('Bay_Irradiance')])
})

it('preserves the full machine hall behind the operator and the clearance above it', () => {
  const bounds = new Box3().setFromObject(scene)
  const size = bounds.getSize(new Vector3())
  expect(size.x).toBeGreaterThan(21)
  expect(size.y).toBeGreaterThan(5.5)
  expect(bounds.min.z).toBeLessThan(-24)
  expect(bounds.max.z).toBeGreaterThan(3)
})
