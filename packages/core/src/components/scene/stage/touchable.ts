import {
  Box3,
  CylinderGeometry,
  ExtrudeGeometry,
  Matrix4,
  Mesh,
  Shape,
  Vector3,
  type BufferGeometry,
  type Intersection,
  type Raycaster
} from 'three'
import { distance, inside, type Point, type Stage } from '@ci-avatar/engine/walk'

/** Furniture is taken for as high as this, so that a tap on what stands on a table is a tap on the table. */
const furniture = 1.3
/** The top of a desk. What is seen above it is on it, or behind it. */
const desktop = 0.72
/** What a tap takes a seat for: a box from the floor to the top of a chair's back. */
export const chair = [0.7, 1, 0.7] as const

/** A floor outline, drawn on its back so that it lies flat once turned over. */
export const outline = (points: readonly Point[]) => {
  const shape = new Shape()
  points.forEach(({ x, z }, i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)))
  shape.closePath()
  return shape
}

/** What stands on a scene's floor, and the seat it is, if it is one. */
export const standing = ({ floor, seats }: Stage): { block: BufferGeometry; seat?: string }[] => [
  ...floor.objects.map((object) => ({
    block: new ExtrudeGeometry(outline(object), { depth: furniture, bevelEnabled: false }).rotateX(
      -Math.PI / 2
    ),
    seat: seats.find((seat) => inside(seat, object))?.id
  })),
  ...floor.circles.map(({ radius, ...middle }) => ({
    block: new CylinderGeometry(radius, radius, furniture, 16).translate(middle.x, furniture / 2, middle.z),
    seat: seats.find((seat) => distance(seat, middle) < radius)?.id
  }))
]

const inverse = new Matrix4()
const [enters, leaves, meets] = [new Vector3(), new Vector3(), new Vector3()]

/**
 * How a ray meets furniture, for a mesh that is drawn from both sides. One that passes above a desk's top goes on to
 * the thing with a name that it meets there: a machine behind the desk is in plain sight, and so is what lies on it.
 */
export const seenOver = (boxes: readonly Box3[]) =>
  function raycast(this: Mesh, caster: Raycaster, hits: Intersection[]) {
    const through: Intersection[] = []
    Mesh.prototype.raycast.call(this, caster, through)
    through.sort((a, b) => a.distance - b.distance)
    const [first, last] = [through[0], through.at(-1)]
    // Eyes that are inside it see past it.
    if (!first || !last || last.distance - first.distance < 1e-4) return
    inverse.copy(this.matrixWorld).invert()
    const ray = caster.ray.clone().applyMatrix4(inverse)
    enters.copy(first.point).applyMatrix4(inverse)
    leaves.copy(last.point).applyMatrix4(inverse)
    const over = boxes.some((box) => {
      if (enters.y < desktop || !ray.intersectBox(box, meets)) return false
      const within = meets.distanceTo(ray.origin) < leaves.distanceTo(ray.origin)
      return (within ? meets : leaves).y > desktop
    })
    if (!over) hits.push(first)
  }
