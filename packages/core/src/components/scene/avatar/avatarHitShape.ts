import * as THREE from 'three'

/** The joints that tell where the body is, by the slot names of resolveBones(). */
export type BodyJoints = Partial<Record<string, THREE.Object3D>>

/**
 * The body as capsules, each from one joint to another with a radius in metres. `floor` is the avatar's own origin,
 * between its feet; `crown` is a point 10 cm above the head joint.
 */
const CAPSULES: ReadonlyArray<readonly [from: string, to: string, radius: number]> = [
  ['head', 'crown', 0.12],
  ['hips', 'neck', 0.15],
  ['floor', 'hips', 0.17],
  ['leftArm', 'leftForeArm', 0.07],
  ['leftForeArm', 'leftHand', 0.07],
  ['rightArm', 'rightForeArm', 0.07],
  ['rightForeArm', 'rightHand', 0.07]
]

const [onRay, onLine] = [new THREE.Vector3(), new THREE.Vector3()]

/**
 * Makes pointers hit the avatar as a few capsules that follow its bones, not as triangles.
 *
 * In XR every controller and hand tests the avatar on every frame, and three.js tests a skinned mesh by posing each
 * triangle on the CPU: 30 ms a frame for 30,000 triangles with face shapes. An avatar without the joints keeps that.
 */
export const setAvatarHitShape = (avatar: THREE.Object3D, joints: BodyJoints) => {
  if (!joints.hips || !joints.neck || !joints.head) return

  const place = (name: string): THREE.Vector3 | undefined => {
    if (name === 'floor') return new THREE.Vector3().setFromMatrixPosition(avatar.matrixWorld)
    const joint = joints[name === 'crown' ? 'head' : name]
    const point = joint && new THREE.Vector3().setFromMatrixPosition(joint.matrixWorld)
    return name === 'crown' ? point?.addScaledVector(new THREE.Vector3().setFromMatrixColumn(avatar.matrixWorld, 1), 0.1) : point
  }

  const capsules = () => {
    const scale = avatar.matrixWorld.getMaxScaleOnAxis()
    return CAPSULES.flatMap(([from, to, radius]) => {
      const [a, b] = [place(from), place(to)]
      return a && b ? [{ a, b, radius: radius * scale }] : []
    })
  }

  // The nearest capsule is the hit. `false` tells three's raycaster to leave out the meshes below this object.
  avatar.raycast = ({ ray, near, far }, intersects) => {
    let hit: THREE.Intersection | undefined
    for (const { a, b, radius } of capsules()) {
      const gap = ray.distanceSqToSegment(a, b, onRay)
      if (gap > radius * radius) continue
      const distance = Math.max(0, onRay.distanceTo(ray.origin) - Math.sqrt(radius * radius - gap))
      if (distance < near || distance > far || (hit && hit.distance <= distance)) continue
      hit = { distance, point: ray.at(distance, new THREE.Vector3()), object: avatar }
    }
    if (hit) intersects.push(hit)
    return false
  }

  // The same two things for the pointers of @react-three/xr: a hand touches with a sphere.
  const xr = avatar as THREE.Object3D & { spherecast?: (sphere: THREE.Sphere, intersects: THREE.Intersection[]) => void; intersectChildren?: boolean }
  xr.intersectChildren = false
  xr.spherecast = ({ center, radius: reach }, intersects) => {
    let hit: THREE.Intersection | undefined
    for (const { a, b, radius } of capsules()) {
      new THREE.Line3(a, b).closestPointToPoint(center, true, onLine)
      const distance = Math.max(0, onLine.distanceTo(center) - radius)
      if (distance > reach || (hit && hit.distance <= distance)) continue
      hit = { distance, point: center.clone().lerp(onLine, distance / (distance + radius)), object: avatar }
    }
    if (hit) intersects.push(hit)
  }
}
