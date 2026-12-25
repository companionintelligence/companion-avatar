import * as THREE from 'three'

/**
 * Graphics cards store a picture in tiles, and round its width and height up to whole ones. This is a tile of 16 KB, at
 * eight bytes for each entry.
 */
const TILE = { width: 64, height: 32 }

/**
 * How many entries of a shape to put in a row, so that they fill few tiles and the picture is nearly square. three.js puts
 * them in one or two rows of up to 16384, and some cards make those 16 or more rows high: 290 MB for a face that needs 10.
 */
export const rowLength = (entries: number): number => {
  const tiles = (row: number) => (row / TILE.width) * Math.ceil(entries / row / TILE.height)
  const square = Math.sqrt(entries)
  // A strip fills few tiles too, but one for a very large head is higher than some cards can store
  let best = TILE.width * Math.ceil(square / 2 / TILE.width)
  for (let row = best; row < square + TILE.width; row += TILE.width) if (tiles(row) <= tiles(best)) best = row
  return best
}

/** Draws nothing, but three.js gets the face shapes ready for it. */
const nothing = new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: `uniform highp sampler2DArray morphTargetsTexture;
void main() { gl_Position = texelFetch( morphTargetsTexture, ivec3( 0 ), 0 ); }`,
  fragmentShader: `out highp vec4 colour;
void main() { colour = vec4( 0.0 ); }`
})

/**
 * Gets the face shapes of an avatar ready to draw, in 16-bit numbers instead of 32 and in a compact form. A point that
 * moves 4 cm is then off by 0.02 mm at most. three.js would do it when it first draws the avatar, and then keeps what it
 * made for as long as the avatar is loaded, so this has to come first. It also frees the copy three.js keeps in the page.
 */
export const packFaceShapes = (renderer: THREE.WebGLRenderer, avatar: THREE.Object3D): void => {
  const { capabilities, properties, xr } = renderer
  const longest = capabilities.maxTextureSize
  const stage = new THREE.Scene()
  avatar.traverse((child) => {
    const { geometry } = child as THREE.Mesh
    const { position, normal } = geometry?.morphAttributes ?? {}
    if (!position) return
    const standIn = new THREE.Mesh(geometry, nothing)
    standIn.frustumCulled = false
    // The longest picture of the card is what three.js takes for the length of a row
    standIn.onBeforeRender = () => void (capabilities.maxTextureSize = rowLength(position[0].count * (normal ? 2 : 1)))
    stage.add(standIn)
  })
  if (stage.children.length === 0) return

  const made: THREE.DataArrayTexture[] = []
  const { get } = properties
  // three.js asks for this right before it uploads a texture. It keeps its face shapes to itself otherwise.
  properties.get = (thing) => {
    if ((thing as THREE.DataArrayTexture).isDataArrayTexture) {
      const shapes = thing as THREE.DataArrayTexture
      capabilities.maxTextureSize = longest
      shapes.internalFormat = 'RGBA16F'
      made.push(shapes)
    }
    return get(thing)
  }
  const [screen, inHeadset] = [renderer.getRenderTarget(), xr.enabled]
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  try {
    xr.enabled = false
    renderer.setRenderTarget(target)
    renderer.render(stage, new THREE.Camera())
  } finally {
    renderer.setRenderTarget(screen)
    xr.enabled = inHeadset
    properties.get = get
    capabilities.maxTextureSize = longest
    target.dispose()
  }
  // It makes them anew from the model when a lost context comes back.
  for (const shapes of made) shapes.image.data = null
}
