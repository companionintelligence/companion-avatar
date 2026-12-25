import type { MToonMaterial, VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/Addons.js'

import { COMPANION_LOGO } from './companionLogo'

/** Sport Boy, as his file names him and his shirt, and the size of the shirt's picture in pixels. */
const SHIRT = { title: 'ubiq sport boy', material: /_Tops_01_CLOTH/, width: 1024, height: 2048 }
/** Where another company's name is printed on that picture, with a margin. */
const OLD_PRINT = new THREE.Box2(new THREE.Vector2(372, 354), new THREE.Vector2(652, 422))
/** The part of the picture that gets a mesh of its own: room for the old print and for the logo. */
const CHEST = OLD_PRINT.clone().expandByScalar(12)
/** Companion's logo on his chest, in metres: how wide it is, and how high its middle is above the floor. */
const LOGO = { width: 0.22, height: 1.52 }
/** The logo's own colours, but for its words: those are aqua, which is too pale for a white shirt. */
const COLOURS = { petrol: '#066c80', teal: '#00a9a7', aqua: '#72ddd4', words: '#066c80' }
/** The chest is drawn this much finer than the rest of the shirt, about as fine as a 4K screen shows it. */
const FINER = 4

type Shirt = THREE.SkinnedMesh<THREE.BufferGeometry, MToonMaterial>
/** The corners of a triangle: their numbers, and where they are on the shirt's picture and on the logo. */
type Triangle = { corners: number[]; onPicture: THREE.Vector2[]; onLogo: THREE.Vector2[] }

const findShirt = (gltf: GLTF, vrm: VRM): Shirt | undefined => {
  if (gltf.parser.json.extensions?.VRM?.meta?.title?.trim() !== SHIRT.title) return undefined
  let shirt: Shirt | undefined
  vrm.scene.traverse((node) => {
    const mesh = node as Shirt
    if (!mesh.isSkinnedMesh || !SHIRT.material.test(mesh.material.name)) return
    const picture = mesh.material.map?.image as ImageBitmap | undefined
    if (picture?.width === SHIRT.width && picture.height === SHIRT.height) shirt = mesh
  })
  return shirt
}

const trianglesOf = ({ index, attributes: { uv, position } }: THREE.BufferGeometry): Triangle[] => {
  const perMetre = COMPANION_LOGO.width / LOGO.width
  return Array.from({ length: index!.count / 3 }, (_, i) => {
    const corners = [0, 1, 2].map((n) => index!.getX(3 * i + n))
    return {
      corners,
      onPicture: corners.map((n) => new THREE.Vector2(uv.getX(n) * SHIRT.width, uv.getY(n) * SHIRT.height)),
      // As somebody in front of him sees it. He looks along -Z in his file, so what is on the right for us is at -X.
      onLogo: corners.map((n) => new THREE.Vector2(
        COMPANION_LOGO.width / 2 - position.getX(n) * perMetre,
        COMPANION_LOGO.height / 2 - (position.getY(n) - LOGO.height) * perMetre
      ))
    }
  })
}

const matrixOf = ([a, b, c]: THREE.Vector2[]) => new THREE.Matrix3(a.x, b.x, c.x, a.y, b.y, c.y, 1, 1, 1)

/** Draws the piece of the logo that is on one triangle. The picture is stretched over the chest: a straight logo is bent on it. */
const drawLogo = (context: CanvasRenderingContext2D, { onPicture, onLogo }: Triangle) => {
  context.save()
  const middle = onPicture.reduce((sum, corner) => sum.add(corner), new THREE.Vector2()).divideScalar(3)
  context.beginPath()
  for (const corner of onPicture) {
    // A little larger than the triangle, or the joint between two of them would show as a pale line
    const { x, y } = corner.clone().sub(middle).multiplyScalar(1.03).add(middle)
    context.lineTo(x, y)
  }
  context.clip()
  const { elements: m } = matrixOf(onPicture).multiply(matrixOf(onLogo).invert())
  context.transform(m[0], m[1], m[3], m[4], m[6], m[7])
  for (const name of ['petrol', 'teal', 'aqua', 'words'] as const) {
    context.fillStyle = COLOURS[name]
    context.fill(new Path2D(COMPANION_LOGO[name]))
  }
  context.restore()
}

/** A part of the shirt's picture, drawn finer: its cloth, also where the old print was, and the logo on it. */
const paint = async (picture: CanvasImageSource, part: THREE.Box2, triangles: Triangle[]): Promise<ImageBitmap> => {
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = part.getSize(new THREE.Vector2()).multiplyScalar(FINER)
  const context = canvas.getContext('2d')!
  // From here on, one unit is one pixel of the shirt's picture
  context.scale(FINER, FINER)
  context.translate(-part.min.x, -part.min.y)
  context.drawImage(picture, 0, 0)

  // The line of cloth above the old print fades into the one below it
  const { min, max } = OLD_PRINT
  const width = max.x - min.x
  for (let y = min.y; y < max.y; y += 1 / FINER) {
    context.globalAlpha = 1
    context.drawImage(picture, min.x, min.y - 1, width, 1, min.x, y, width, 1 / FINER)
    context.globalAlpha = (y - min.y) / (max.y - min.y)
    context.drawImage(picture, min.x, max.y, width, 1, min.x, y, width, 1 / FINER)
  }
  context.globalAlpha = 1
  triangles.forEach((triangle) => drawLogo(context, triangle))
  // Not the canvas itself, because fitTextures can only shrink a bitmap for a phone
  return createImageBitmap(canvas)
}

/**
 * Puts Companion's logo on Sport Boy's shirt, over the name of another company that it came with. That happens on the
 * visitor's screen, because his file has to stay as its author made it. The triangles of the chest become a mesh with a
 * picture of its own, so that the logo is sharp without a sharper picture for the whole shirt.
 * Everybody else stays as they are, and so does he if his shirt is not the one described above or cannot be painted.
 */
export const printShirt = async (gltf: GLTF): Promise<void> => {
  const vrm = gltf.userData.vrm as VRM | undefined
  const shirt = vrm && findShirt(gltf, vrm)
  if (!shirt) return
  const { geometry, material } = shirt
  const [onChest, elsewhere] = [[] as Triangle[], [] as Triangle[]]
  const part = CHEST.clone()
  for (const triangle of trianglesOf(geometry)) {
    const covers = new THREE.Box2().setFromPoints(triangle.onPicture)
    ;(covers.intersectsBox(CHEST) ? onChest : elsewhere).push(triangle)
    if (covers.intersectsBox(CHEST)) part.union(covers)
  }
  part.min.floor()
  part.max.ceil()
  const picture = await paint(material.map!.image as CanvasImageSource, part, onChest).catch(() => undefined)
  if (!picture) return

  const map = material.map!.clone()
  map.source = new THREE.Source(picture)
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping

  const chest = shirt.clone()
  chest.geometry = geometry.clone().setIndex(onChest.flatMap(({ corners }) => corners))
  const { uv } = chest.geometry.attributes
  const size = part.getSize(new THREE.Vector2())
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) * SHIRT.width - part.min.x) / size.x, (uv.getY(i) * SHIRT.height - part.min.y) / size.y)
  }
  chest.material = material.clone()
  chest.material.map = map
  chest.material.shadeMultiplyTexture = map
  vrm.materials?.push(chest.material)

  geometry.setIndex(elsewhere.flatMap(({ corners }) => corners))
  shirt.parent!.add(chest)
}
