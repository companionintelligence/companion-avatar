import { BufferGeometry, Matrix4, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three'

/** The two Rocketbox bind frames. Head +x runs up the neck and +z points towards the left ear.
 * Inverting this orientation makes the splats' +y up and +z out of the face, including after a turn. */
export const headBasis = (female: boolean) => {
  const a = female ? 0.538039 : 0.536467
  const b = female ? 0.458818 : 0.460654
  return new Quaternion(a, b, a, b).normalize()
}

/** Keep the rig’s skinned neck below the jaw. Remove all face, eye, eyebrow and mouth triangles even in profile.
 * The cut is made in head space, independent of the current camera and stage transform. */
function backing(part: SkinnedMesh, bone: Object3D, female: boolean) {
  const original = part.geometry
  const index = original.index
  if (!index) throw new Error('An indexed head is required for the Gaussian body.')
  const vertices = original.getAttribute('position')
  const keep = new Uint8Array(vertices.count)
  const point = new Vector3()
  const transform = new Matrix4()
    .makeRotationFromQuaternion(headBasis(female))
    .multiply(bone.matrixWorld.clone().invert())
    .multiply(part.matrixWorld)
  for (let i = 0; i < vertices.count; i++) {
    part.getVertexPosition(i, point).applyMatrix4(transform)
    // The skin of an open collar runs down into the shirt. Never crop that part.
    // Keep the throat across its full width, taper behind the chin above it. A vertical
    // cut either leaves a visible hole at the throat or intersects the moving lower lip.
    const front = point.y < -0.012 ? 0.082 : 0.043
    const neck = point.y < 0.035 && point.z < front && point.z > -0.067
    if (neck || (point.y < -0.05 && point.z > -0.105)) keep[i] = 1
  }
  const triangles: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    if (keep[a] && keep[b] && keep[c]) triangles.push(a, b, c)
  }
  // Leave the loader's geometry and skin weights untouched for an ordinary avatar selected next.
  const shell = new BufferGeometry()
  shell.setIndex(triangles)
  shell.attributes = original.attributes
  shell.morphAttributes = original.morphAttributes
  shell.morphTargetsRelative = original.morphTargetsRelative
  return shell
}

export function fitHead(scene: Object3D, bone: Object3D, female: boolean) {
  scene.updateWorldMatrix(true, true)
  const removed: (() => void)[] = []
  scene.traverse((part) => {
    if (!(part instanceof SkinnedMesh)) return
    if (part.material.name.endsWith('_opacity')) {
      const visible = part.visible
      part.visible = false
      removed.push(() => {
        part.visible = visible
      })
    } else if (part.material.name.endsWith('_head')) {
      const original = part.geometry
      const shell = backing(part, bone, female)
      part.geometry = shell
      removed.push(() => {
        part.geometry = original
        shell.dispose()
      })
    }
  })
  return () => removed.forEach((fn) => fn())
}
