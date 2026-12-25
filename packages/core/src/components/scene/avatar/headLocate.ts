import { readRig } from '@ci-avatar/engine'
import * as THREE from 'three'

import { namedEyeNodes } from '../../../services/emote/modules/faceFrame'

const seen = new WeakSet<THREE.Object3D>()

/**
 * Turn a model round that was made with its back to us, which its skeleton shows: the left arm is then on our left.
 * Its motions, its gaze and the camera all take a model to face +z. Looked at once, before anything has moved it.
 */
export function turnToFront(scene: THREE.Object3D) {
  if (seen.has(scene)) return
  seen.add(scene)
  const { leftArm, rightArm } = readRig(scene)?.nodes ?? {}
  if (!leftArm || !rightArm) return
  const across = (arm: THREE.Object3D) => arm.getWorldPosition(new THREE.Vector3()).x
  if (across(leftArm) > across(rightArm)) return
  const round = new THREE.Matrix4().makeRotationY(Math.PI)
  for (const part of scene.children) part.applyMatrix4(round)
}

/** Metres a VRM 0.x avatar is pushed along +x after its head is located. */
export const VRM0_HEAD_OFFSET_X = 0.2

/**
 * The x each VRM 0.x avatar had before its offset. Keyed on the avatar object, not on a
 * component ref: a remount gets the same cached scene (useLoader caches by URL), so a
 * per-mount base would stack the offset again each time.
 */
const vrm0BaseX = new WeakMap<THREE.Object3D, number>()

export interface HeadLocateOptions {
  /**
   * Whether the avatar is a VRM, which takes the x offset. The facing is read from the eye bones;
   * with none found, a VRM is taken to face -z and any other rig +z.
   */
  isVRM: boolean
  /** Metres from the head to the camera, along the avatar's facing. */
  cameraDistance: number
  /** Metres to lower the look-at below the head. */
  cameraTargetDrop: number
}

/** What the camera looks at and where it stands. */
export interface HeadView {
  cameraTarget: [number, number, number]
  cameraPosition: [number, number, number]
}

/** The front of each avatar by its head, as `facingFromEyes` found it. */
const fronts = new WeakMap<THREE.Object3D, THREE.Vector3>()

export interface HeadLocation extends HeadView {
  /** The head's world position, after any VRM 0.x offset. */
  headWorldPosition: THREE.Vector3
}

/** Metres from the floor to the head of most avatars, to within ten centimetres. */
const USUAL_HEAD_HEIGHT = 1.6

/**
 * Where the camera should look and stand for an avatar that is still loading, going by where most heads are. The room is
 * seen from there until locateAvatarHead has found the head, or it would jump when the avatar arrives.
 */
export const guessAvatarHead = ({ isVRM, cameraDistance, cameraTargetDrop }: HeadLocateOptions): HeadView => {
  const x = isVRM ? VRM0_HEAD_OFFSET_X : 0
  return {
    cameraTarget: [x, USUAL_HEAD_HEIGHT - cameraTargetDrop, 0],
    cameraPosition: [x, USUAL_HEAD_HEIGHT, cameraDistance]
  }
}

/**
 * Which way the face looks: from the head toward the midpoint of its eye bones, flattened onto
 * the avatar's own XZ plane, which is level for the avatar. Undefined when the head has no eye
 * bones, or they sit level with the head so there is no horizontal direction to read.
 *
 * Read once, when the avatar is new. Later its head may be turned to a visitor at its side, and the
 * page would keep looking at it from there after a session, or after a phone was turned.
 *
 * The plane must be the avatar's, not the head's parent's. The Ready Player Me and Mixamo rigs rest
 * with the neck leaning forward about 23 degrees, so the neck's XZ plane slopes down toward the
 * front, and a facing flattened there points below the horizon and parks the camera under the head.
 */
const facingFromEyes = (
  avatar: THREE.Object3D,
  head: THREE.Object3D,
  headWorldPosition: THREE.Vector3
): THREE.Vector3 | undefined => {
  const avatarWorldQuat = avatar.getWorldQuaternion(new THREE.Quaternion())
  const known = fronts.get(head)
  if (known) return known.clone().applyQuaternion(avatarWorldQuat)

  const eyes = namedEyeNodes(head)
  if (eyes.length === 0) return undefined

  const eyeMidpoint = new THREE.Vector3()
  for (const eye of eyes) eyeMidpoint.add(eye.getWorldPosition(new THREE.Vector3()))
  eyeMidpoint.divideScalar(eyes.length)

  const horizontal = eyeMidpoint.sub(headWorldPosition).applyQuaternion(avatarWorldQuat.clone().invert())
  horizontal.y = 0
  if (horizontal.lengthSq() < 1e-10) return undefined
  fronts.set(head, horizontal.normalize().clone())
  return horizontal.applyQuaternion(avatarWorldQuat)
}

/**
 * Work out where the camera should look and sit for an avatar's head. The VRM 0.x
 * offset is applied first, so the camera (and the voice, which uses the same head
 * position) follow the head where it is drawn rather than where it was before the shift.
 */
export const locateAvatarHead = (
  avatar: THREE.Object3D,
  head: THREE.Object3D,
  options: HeadLocateOptions
): HeadLocation => {
  const { isVRM, cameraDistance, cameraTargetDrop } = options
  if (isVRM) {
    let base = vrm0BaseX.get(avatar)
    if (base === undefined) {
      base = avatar.position.x
      vrm0BaseX.set(avatar, base)
    }
    avatar.position.x = base + VRM0_HEAD_OFFSET_X
  }

  const headWorldPosition = new THREE.Vector3()
  head.getWorldPosition(headWorldPosition)
  const avatarWorldQuat = new THREE.Quaternion()
  avatar.getWorldQuaternion(avatarWorldQuat)
  const forward =
    facingFromEyes(avatar, head, headWorldPosition) ??
    new THREE.Vector3(0, 0, isVRM ? -1 : 1).applyQuaternion(avatarWorldQuat).normalize()
  const cameraTarget = headWorldPosition.clone().add(new THREE.Vector3(0, -cameraTargetDrop, 0))
  const cameraPosition = headWorldPosition.clone().add(forward.multiplyScalar(cameraDistance))
  return {
    headWorldPosition,
    cameraTarget: cameraTarget.toArray() as [number, number, number],
    cameraPosition: cameraPosition.toArray() as [number, number, number]
  }
}
