import type { VRM } from '@pixiv/three-vrm'
import { Quaternion, type AnimationClip, type Object3D } from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/Addons.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import {
  JOINTS,
  Retarget,
  measureClips,
  readRig,
  recordedRig,
  sourceRig,
  takeCut,
  vrmBoneOf,
  type BodyClips,
  type Cut,
  type Joint,
  type MotionRig,
  type Take
} from '@ci-avatar/engine'
import { afterNextFrame } from '../../../services/animation/clipQueue'
import { bindAnimationClipToModel } from './animationTrackBinding'
import { forgetFailedClips, loadClipFile, type ClipFile } from './clipFiles'

/**
 * Body motion for whichever avatar is showing. The clips were recorded on three different skeletons, so
 * each is carried over to the avatar's own the first time it is asked for. Nothing here loads until then:
 * the avatar's own catalogue is what it stands and talks with.
 */

/** Each model's skeleton at rest, read the first time the model is seen. Later it may be in mid-gesture. */
const rigs = new WeakMap<Object3D, MotionRig | null>()

/** The skeleton of a loaded avatar, or undefined for one with nothing to move. */
export function rigOf(scene: Object3D, vrm?: VRM): MotionRig | undefined {
  let rig = rigs.get(scene)
  if (rig === undefined) {
    rig = readRig(scene, vrm?.humanoid ? declared(vrm) : {}) ?? null
    rigs.set(scene, rig)
  }
  return rig ?? undefined
}

/** A VRM says itself which node is which joint, and how each rests. */
function declared({ humanoid }: VRM) {
  type Name = Parameters<typeof humanoid.getRawBoneNode>[0]
  const rests = new Map<Object3D, Quaternion>()
  for (const joint of JOINTS) {
    const name = vrmBoneOf(joint) as Name
    const node = humanoid.getRawBoneNode(name)
    const rotation = humanoid.rawRestPose[name]?.rotation
    if (node && rotation) rests.set(node, new Quaternion().fromArray(rotation))
  }
  return {
    find: (joint: Joint) => humanoid.getRawBoneNode(vrmBoneOf(joint) as Name),
    restOf: (node: Object3D) => rests.get(node) ?? node.quaternion
  }
}

/**
 * A clip from a GLB file for the mixer of a model. The models share the axes of the skeletons the clips were recorded on
 * and take their keys as they are. Only the Companion has axes of its own, so every key is turned for it.
 */
export function bindClip(
  clip: AnimationClip,
  source: Object3D,
  scene: Object3D,
  name: string
): AnimationClip {
  const [from, to] = [recordedRig(source), rigOf(scene)]
  const retarget = from && to && new Retarget(from, to)
  if (retarget && !retarget.alike) return retarget.rekey(clip, name)
  const [recorded, own] = [from, to].map((rig) => rig?.joints.hips?.at.y ?? 0)
  const grown = recorded > 0 && own > 0 ? own / recorded : 1
  return bindAnimationClipToModel(clip, scene, name, { sourceRoot: source, dropHeadAndNeck: true, grown })
}

const files = new Map<string, Promise<GLTF>>()
/** A motion file, fetched once. A failure is forgotten, so the next request tries again. */
function load(path: string): Promise<GLTF> {
  let file = files.get(path)
  if (!file) {
    file = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(path)
    files.set(path, file)
    file.catch(() => files.delete(path))
  }
  return file
}

const root = '/assets/animations/'
const setFile = (feminine: boolean) => `rocketbox/rocketbox-anims-${feminine ? 'female' : 'male'}.glb`

/** The set of clips that a walk is made from. Some avatars stand and talk with it as well, so it is the same file as theirs. */
function loadSet(feminine: boolean): Promise<ClipFile> {
  const file = loadClipFile(root + setFile(feminine), afterNextFrame)
  // As with the other motions, the next request tries again.
  file.catch(forgetFailedClips)
  return file
}

const bodies = new Map<string, Promise<BodyClips | undefined>>()
/**
 * The walk, turns and chair clips an avatar moves about with. The avatar is shown by then, so reading the file and
 * measuring what is in it each have a frame of their own: together they would hold a slow phone up for a quarter of a second.
 */
export function bodyClips(feminine: boolean): Promise<BodyClips | undefined> {
  const file = setFile(feminine)
  let body = bodies.get(file)
  if (!body) {
    body = loadSet(feminine).then(async ({ animations, scene }) => {
      await afterNextFrame()
      return measureClips(animations, scene)
    })
    bodies.set(file, body)
    body.catch(() => bodies.delete(file))
  }
  return body
}

const made = new WeakMap<MotionRig, Map<Cut, Promise<Take>>>()

/** A piece of a clip made over for one avatar's skeleton, once. */
export function takeFor(cut: Cut, rig: MotionRig, feminine: boolean): Promise<Take> {
  let mine = made.get(rig)
  if (!mine) made.set(rig, (mine = new Map()))
  let take = mine.get(cut)
  if (!take) {
    take = make(cut, rig, feminine)
    mine.set(cut, take)
    take.catch(() => mine.delete(cut))
  }
  return take
}

const sources = new WeakMap<GLTF | ClipFile, Promise<MotionRig | undefined>>()

async function make(cut: Cut, rig: MotionRig, feminine: boolean): Promise<Take> {
  const gltf = await (cut.file ? load(root + cut.file) : loadSet(feminine))
  let source = sources.get(gltf)
  if (!source) sources.set(gltf, (source = sourceRig(gltf)))
  const from = await source
  const take = from && takeCut(cut, gltf.animations, from, rig, feminine)
  if (!take) throw Error(`${cut.file ?? setFile(feminine)} has no such motion`)
  return take
}
