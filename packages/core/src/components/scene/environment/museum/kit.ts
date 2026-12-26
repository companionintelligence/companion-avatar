/** A small set of metre-scale parts. Builders work in local coordinates with +Z facing the visitor. */
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type Material,
  type Object3D,
  type Texture
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type XYZ = [number, number, number]
type Axis = 'x' | 'y' | 'z'
type Behaviour = 'spin' | 'on' | 'off' | 'blink'
export interface Part {
  node: Group
  id: string
  kind: Behaviour
}

export function group(parent: Object3D, x = 0, y = 0, z = 0) {
  const child = new Group()
  child.position.set(x, y, z)
  parent.add(child)
  return child
}

export function motion(parent: Object3D, id: string, kind: Behaviour, x = 0, y = 0, z = 0) {
  const node = group(parent, x, y, z)
  node.userData.drive = { id, kind }
  return node
}

function solid(
  parent: Object3D,
  paint: string,
  geometry: BufferGeometry,
  x: number,
  y: number,
  z: number,
  lit = false
) {
  const material = lit
    ? new MeshBasicMaterial({ color: paint, toneMapped: false })
    : new MeshStandardMaterial({ color: paint, roughness: 0.68 })
  const mesh = new Mesh(geometry, material)
  mesh.userData.batch = lit ? 'lit' : 'solid'
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

export function box(
  parent: Object3D,
  paint: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0
) {
  return solid(
    parent,
    paint,
    r > 0 ? new RoundedBoxGeometry(w, h, d, 1, r) : new BoxGeometry(w, h, d),
    x,
    y,
    z
  )
}

export function luminous(
  parent: Object3D,
  paint: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number
) {
  return solid(parent, paint, new BoxGeometry(w, h, d), x, y, z, true)
}

export function cyl(
  parent: Object3D,
  paint: string,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  axis: Axis = 'y',
  segments = 24
) {
  const geo = new CylinderGeometry(radius, radius, height, segments)
  if (axis === 'x') geo.rotateZ(Math.PI / 2)
  if (axis === 'z') geo.rotateX(Math.PI / 2)
  return solid(parent, paint, geo, x, y, z)
}

export function ring(
  parent: Object3D,
  paint: string,
  x: number,
  y: number,
  z: number,
  radius: number,
  tube: number
) {
  return solid(parent, paint, new TorusGeometry(radius, tube, 7, 32), x, y, z)
}

export function wire(parent: Object3D, paint: string, radius: number, points: XYZ[]) {
  const path = new CatmullRomCurve3(points.map((p) => new Vector3(...p)))
  return solid(parent, paint, new TubeGeometry(path, points.length * 4, radius, 6, false), 0, 0, 0)
}

export function lamp(parent: Object3D, paint: string, x: number, y: number, z: number, radius: number) {
  return solid(parent, paint, new SphereGeometry(radius, 10, 6), x, y, z, true)
}

export function graphic(
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  pixels = 512,
  transparent = false
) {
  const material = new MeshBasicMaterial({ toneMapped: false, transparent, depthWrite: !transparent })
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = pixels
    canvas.height = Math.max(16, Math.min(1024, Math.round((pixels * h) / w)))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      draw(ctx, canvas.width, canvas.height)
      const map = new CanvasTexture(canvas)
      map.colorSpace = SRGBColorSpace
      map.anisotropy = 4
      material.map = map
    }
  }
  const mesh = new Mesh(new PlaneGeometry(w, h), material)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

export function label(
  parent: Object3D,
  text: string,
  color: string,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  background?: string
) {
  return graphic(
    parent,
    x,
    y,
    z,
    width,
    height,
    (c, w, h) => {
      if (background) {
        c.fillStyle = background
        c.fillRect(0, 0, w, h)
      }
      c.fillStyle = color
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = 'bold ' + Math.round(h * 0.76) + 'px Arial, sans-serif'
      c.fillText(text, w * 0.5, h * 0.54, w * 0.95)
    },
    width > 1 ? 768 : 256,
    !background
  )
}

/** Bake per-part transforms and paint into vertices, keeping map, glass and moving subtrees separate. */
export function assemble(root: Group): Part[] {
  const parts: Part[] = []
  const bake = (base: Group) => {
    const collect = new Map<string, Mesh<BufferGeometry, MeshStandardMaterial | MeshBasicMaterial>[]>()
    const visit = (obj: Object3D) => {
      if (obj !== base && obj instanceof Group && obj.userData.drive) {
        parts.push({ node: obj, ...obj.userData.drive })
        bake(obj)
        return
      }
      if (obj instanceof Mesh && obj.userData.batch && !obj.material.map && !obj.material.transparent) {
        const key = obj.userData.batch
        if (!collect.has(key)) collect.set(key, [])
        collect.get(key)!.push(obj)
      }
      for (const child of obj.children) visit(child)
    }
    visit(base)
    const local = base.matrixWorld.clone().invert()
    for (const [type, pieces] of collect) {
      const geometries = pieces.map((piece) => {
        const source = piece.geometry
        const geo = source.index ? source.toNonIndexed() : source.clone()
        geo.applyMatrix4(local.clone().multiply(piece.matrixWorld))
        geo.deleteAttribute('uv')
        const rgb = new Float32Array(geo.attributes.position.count * 3)
        const c = new Color().copy(piece.material.color)
        for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
        geo.setAttribute('color', new Float32BufferAttribute(rgb, 3))
        piece.removeFromParent()
        source.dispose()
        piece.material.dispose()
        return geo
      })
      const merged = mergeGeometries(geometries, false)
      for (const geo of geometries) geo.dispose()
      const paint =
        type === 'lit'
          ? new MeshBasicMaterial({ vertexColors: true, toneMapped: false })
          : new MeshStandardMaterial({ color: 0xbcbcbc, vertexColors: true, roughness: 0.81 })
      base.add(new Mesh(merged, paint))
    }
  }
  root.updateMatrixWorld(true)
  bake(root)
  return parts
}

export function disposeMuseum(room: Group) {
  const materials = new Set<Material & { map?: Texture | null }>()
  room.traverse((node) => {
    if (!(node instanceof Mesh)) return
    node.geometry.dispose()
    for (const m of [node.material].flat()) materials.add(m)
  })
  for (const m of materials) {
    m.map?.dispose()
    m.dispose()
  }
}

/** Keep the active state visible even when the visitor chooses to stop motion. */
export function animate(
  parts: readonly Part[],
  using: readonly string[],
  elapsed: number,
  dt: number,
  reduced: boolean
) {
  for (const { node, kind, id } of parts) {
    const active = using.includes(id)
    if (kind === 'spin') {
      if (active && !reduced) node.rotation.z -= Math.min(0.08, dt) * 3.4
    } else
      node.visible =
        kind === 'off' ? !active : active && (kind !== 'blink' || reduced || Math.sin(elapsed * 5) > -0.15)
  }
}
