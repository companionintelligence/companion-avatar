import type * as THREE from 'three'
import { Vector2, Vector3 } from 'three'

/** Triangles measured per mesh. */
const SAMPLES = 300
/** Pictures of this size and smaller are left alone: there is nothing to gain. */
const SMALL = 256
/**
 * The longest side of any picture. One of 4096 pixels takes 85 MB of graphics memory, four times as much, and shows no
 * difference on a 4K screen: compared on Maya, whose pictures have that size.
 */
const LARGEST = 2048

export const texturesOf = (material: THREE.Material): THREE.Texture[] => {
  // A VRM's toon material keeps its pictures in its uniforms.
  const uniforms = Object.values((material as THREE.ShaderMaterial).uniforms ?? {}).map(({ value }) => value)
  return [...Object.values(material), ...uniforms].filter((value) => value?.isTexture)
}

/** How much of a picture (1 is all of it) lies on a square metre of a mesh, for one set of UVs. */
const coverage = (mesh: THREE.Mesh, uv: THREE.BufferAttribute): number => {
  const { index, attributes } = mesh.geometry
  const corners = index?.count ?? attributes.position.count
  const step = 3 * Math.ceil(corners / 3 / SAMPLES)
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  const [p, q, r] = [new Vector2(), new Vector2(), new Vector2()]
  let [onPicture, onAvatar] = [0, 0]
  for (let corner = 0; corner + 2 < corners; corner += step) {
    const [i, j, k] = [0, 1, 2].map((n) => index?.getX(corner + n) ?? corner + n)
    // Posed by the bones, because a skinned mesh may store its points at any scale
    mesh.getVertexPosition(i, a).applyMatrix4(mesh.matrixWorld)
    mesh.getVertexPosition(j, b).applyMatrix4(mesh.matrixWorld)
    mesh.getVertexPosition(k, c).applyMatrix4(mesh.matrixWorld)
    onAvatar += b.sub(a).cross(c.sub(a)).length()
    p.fromBufferAttribute(uv, i)
    onPicture += Math.abs(q.fromBufferAttribute(uv, j).sub(p).cross(r.fromBufferAttribute(uv, k).sub(p)))
  }
  return onPicture / onAvatar
}

/** The pixels per metre of each picture on an avatar. Where several meshes share one, those of the coarsest. */
const pixelsPerMetreOf = (avatar: THREE.Object3D): Map<THREE.Source<unknown>, number> => {
  const found = new Map<THREE.Source<unknown>, number>()
  avatar.updateWorldMatrix(true, true)
  avatar.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    const covered = new Map<number, number>()
    for (const texture of [mesh.material].flat().flatMap(texturesOf)) {
      const { source, channel, repeat } = texture
      const uv = mesh.geometry.getAttribute(channel ? `uv${channel}` : 'uv') as THREE.BufferAttribute | undefined
      if (!uv) continue
      if (!covered.has(channel)) covered.set(channel, coverage(mesh, uv))
      const { width, height } = source.data as { width: number; height: number }
      const density = Math.sqrt(covered.get(channel)! * width * height * Math.abs(repeat.x * repeat.y))
      found.set(source, Math.min(density, found.get(source) ?? Infinity))
    }
  })
  return found
}

const fit = async (avatar: THREE.Object3D, pixelsPerMetre: number) => {
  for (const [source, density] of pixelsPerMetreOf(avatar)) {
    const picture = source.data as ImageBitmap
    // Safari before 17 and Firefox before 98 give another kind of picture. Those keep their size.
    if (typeof ImageBitmap === 'undefined' || !(picture instanceof ImageBitmap) || !Number.isFinite(density)) continue
    const side = Math.max(picture.width, picture.height)
    const spare = Math.min(Math.floor(Math.log2(density / pixelsPerMetre)), Math.floor(Math.log2(side / SMALL)))
    const halvings = Math.max(spare, Math.ceil(Math.log2(side / LARGEST)))
    if (halvings < 1) continue
    // One at a time, so that the page can draw between them. A picture that cannot be shrunk stays as it is.
    const small = await createImageBitmap(picture, {
      resizeWidth: Math.max(1, picture.width >> halvings),
      resizeHeight: Math.max(1, picture.height >> halvings),
      resizeQuality: 'medium',
      // As three.js decodes them. Otherwise the see-through edges of hair would turn dark.
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none'
    }).catch(() => undefined)
    if (!small) continue
    source.data = small
    picture.close()
  }
}

const fitted = new WeakMap<THREE.Object3D, Promise<void>>()

/**
 * Halves the pictures of a loaded avatar, before they reach the graphics card, as often as a screen does not show the
 * difference: a head's 2048 pixels are twice what a phone needs for it, while clothes need all of theirs. The files stay the
 * same for every device. `pixelsPerMetre` is how finely the screen shows an avatar with the camera as close as it gets. It
 * works once per avatar, and gives the same promise to everyone who asks.
 */
export const fitTextures = (avatar: THREE.Object3D, pixelsPerMetre: number): Promise<void> => {
  const work = fitted.get(avatar) ?? fit(avatar, pixelsPerMetre)
  fitted.set(avatar, work)
  return work
}
