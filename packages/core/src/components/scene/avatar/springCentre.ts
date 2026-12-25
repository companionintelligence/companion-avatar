import { VRMSpringBoneJoint } from '@pixiv/three-vrm'
import * as THREE from 'three'

/** The inverse of a matrix, worked out again only when the matrix has changed. */
export class InverseOf {
  private readonly matrix: THREE.Matrix4
  private readonly seen = new THREE.Matrix4()
  private readonly inverted = new THREE.Matrix4()

  constructor(matrix: THREE.Matrix4) {
    this.matrix = matrix
  }

  get inverse(): THREE.Matrix4 {
    if (!this.seen.equals(this.matrix)) {
      this.seen.copy(this.matrix)
      this.inverted.copy(this.matrix).invert()
    }
    return this.inverted
  }

  /** three-vrm calls this when a spring gets another centre. There is nothing to put back. */
  revert(): void {}
}

/**
 * Keeps the springs in hair and clothes from slowing the whole page down. Call it before the first avatar is loaded.
 *
 * A spring can swing relative to a bone, its centre, and then three-vrm needs the inverse of that bone's matrix. To hear
 * when the matrix changes it puts a Proxy in the place of its numbers. Browsers compile the functions that multiply and
 * copy matrices for plain arrays. After a single Proxy those functions take up to four times as long and make garbage, for
 * every matrix there is, also with the avatars shown later, until the page is closed. InverseOf compares the numbers instead.
 */
export const watchSpringCentresWithoutProxy = (): void => {
  const center = Object.getOwnPropertyDescriptor(VRMSpringBoneJoint.prototype, 'center')!
  Object.defineProperty(VRMSpringBoneJoint.prototype, 'center', {
    ...center,
    set(this: VRMSpringBoneJoint, bone: THREE.Object3D | null) {
      center.set!.call(this, bone)
      const watcher = bone?.userData.inverseCacheProxy as { revert(): void } | undefined
      if (!bone || !watcher || watcher instanceof InverseOf) return
      watcher.revert()
      bone.userData.inverseCacheProxy = new InverseOf(bone.matrixWorld)
    }
  })
}
