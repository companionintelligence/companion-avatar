import * as THREE from 'three'

import { restLocal } from '../../../services/emote/modules/faceFrame'
import { rollOf } from './armFit'

/** A joint part of the way along an upper arm or a forearm, and the joint whose roll it takes a share of. */
interface TwistJoint {
  joint: THREE.Object3D
  source: THREE.Object3D
  /** Undoes the rotation `source` has at rest. */
  fromRest: THREE.Quaternion
  share: number
}

/**
 * The twist joints of an avatar, read while its joints know their rest (see restLocal).
 *
 * An arm that rolls about its own line turns its skin and sleeve little by little along its length. With one joint at
 * each end they turned all at once, at the shoulder and at the wrist, and were wrung there. `scripts/rpm-hd.mjs` puts
 * joints in between and writes on each whose roll it takes and how much: along an upper arm, less and less of its roll
 * is taken back, and along a forearm, more and more of the hand's is added.
 */
export const findTwistJoints = (avatar: THREE.Object3D): TwistJoint[] => {
  const found: TwistJoint[] = []
  avatar.traverse((joint) => {
    const { rollsWith, share } = joint.userData as { rollsWith?: string; share?: number }
    const source = rollsWith && avatar.getObjectByName(rollsWith)
    if (source && share) found.push({ joint, source, share, fromRest: restLocal(source, new THREE.Quaternion()).invert() })
  })
  return found
}

const turned = new THREE.Quaternion()
const UP = new THREE.Vector3(0, 1, 0)

/** Turns the twist joints for the pose the arms are in now. */
export const turnTwistJoints = (joints: readonly TwistJoint[]): void => {
  for (const { joint, source, fromRest, share } of joints) {
    turned.copy(source.quaternion)
    // Its roll about the line of the bone that the twist joint is on: the source's own, or the one before it
    if (source === joint.parent) turned.premultiply(fromRest)
    else turned.multiply(fromRest)
    // Beyond a quarter turn it runs back to nothing, so that a roll past half a turn does not flip the arm
    joint.quaternion.setFromAxisAngle(UP, share * Math.asin(Math.sin(rollOf(turned))))
  }
}
