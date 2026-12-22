import type { VRM } from '@pixiv/three-vrm'
import { Quaternion, type AnimationClip, type Object3D } from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/Addons.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import {
  JOINTS,
  Retarget,
  measureClips,
  mixamoRig,
  readRig,
  takeOf,
  vrmBoneOf,
  type BodyClips,
  type Joint,
  type MotionRig
} from '@ci-avatar/engine'
import type { Move } from '@ci-avatar/engine/walk'
import type { AnimationClip as ClipEntry } from '../../../services/animation/animationTypes'
import type { EmotionType } from '../../../services/emote/emoteTypes'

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

const bodies = new Map<string, Promise<BodyClips | undefined>>()
/** The walk, turns and chair clips an avatar moves about with. */
export function bodyClips(feminine: boolean): Promise<BodyClips | undefined> {
  const file = setFile(feminine)
  let body = bodies.get(file)
  if (!body) {
    body = load(root + file).then((gltf) => measureClips(gltf.animations, gltf.scene))
    bodies.set(file, body)
    body.catch(() => bodies.delete(file))
  }
  return body
}

interface Source {
  /** A motion file, or the name of a clip in the avatar's own Rocketbox set. */
  file?: string
  clip?: string
  /** The part of the clip to play, seconds. The long ones hold a pose for half a minute. */
  from?: number
  to?: number
  speed?: number
  blend?: number
  face?: EmotionType
}

/**
 * Where each gesture comes from. Nodding and shaking the head are left out because no clip moves the head
 * (see headMoves), and a spin because the director turns the whole avatar.
 */
export const GESTURES: Record<Exclude<Move, 'nod' | 'shake' | 'spin'>, Source> = {
  wave: { clip: 'wave', face: 'happy' },
  bow: { file: 'bow.glb', blend: 450 },
  dance: { file: 'dance.glb', to: 12, blend: 600, face: 'happy' },
  clap: { file: 'Clapping.glb', face: 'happy' },
  cheer: { file: 'Happy-Hand-Gesture.glb', face: 'happy' },
  shrug: { file: 'Whatever-Gesture.glb' },
  think: { file: 'Thinking.glb', speed: 0.9 },
  salute: { file: 'Salute.glb' },
  stretch: { file: 'Shoulder-Rubbing.glb' },
  pose: { file: 'vrm/pose.vrma', face: 'happy' },
  drink: { clip: 'drink', to: 9 },
  phone: { clip: 'phone_talk', to: 9 },
  text: { clip: 'phone_text', to: 9 },
  read: { clip: 'newspaper', to: 10 },
  knock: { clip: 'knock_door', to: 3.2 }
}
/** Clapping is one beat long, so it is played several times over. */
const repeats: Partial<Record<Move, number>> = { clap: 4 }
/** The feminine set dances its own steps. */
const feminineDance = 'rpm/feminine/F_Dances_005.glb'

export interface Gesture {
  clip: AnimationClip
  entry: ClipEntry
  face?: EmotionType
}

const made = new WeakMap<MotionRig, Map<string, Promise<Gesture>>>()

/** A gesture made over for one avatar's skeleton, and how to play it. */
export function gestureFor(move: keyof typeof GESTURES, rig: MotionRig, feminine: boolean): Promise<Gesture> {
  let mine = made.get(rig)
  if (!mine) made.set(rig, (mine = new Map()))
  const name = `gesture-${move}`
  let gesture = mine.get(name)
  if (!gesture) {
    gesture = make(name, move, rig, feminine)
    mine.set(name, gesture)
    gesture.catch(() => mine.delete(name))
  }
  return gesture
}

async function make(
  name: string,
  move: keyof typeof GESTURES,
  rig: MotionRig,
  feminine: boolean
): Promise<Gesture> {
  const { clip: wanted, file, from, to, speed = 1, blend = 400, face } = GESTURES[move]
  const path = file ? root + (move === 'dance' && feminine ? feminineDance : file) : root + setFile(feminine)
  const gltf = await load(path)
  const source = await sourceRig(gltf)
  const animation = wanted ? gltf.animations.find((clip) => clip.name === wanted) : gltf.animations[0]
  if (!source || !animation) throw Error(`${path} has no motion for ${move}`)
  const end = Math.min(to ?? animation.duration, animation.duration)
  const clip = new Retarget(source, rig).clip(takeOf(animation, source), name, { from, to: end })
  const loopCount = repeats[move] ?? 1
  return {
    clip,
    face,
    entry: {
      name,
      path,
      duration: Math.round((clip.duration * loopCount * 1000) / speed),
      weight: 1,
      blendTime: blend,
      category: 'gesture',
      priority: 3,
      speed,
      loopCount
    }
  }
}

const sources = new WeakMap<GLTF, Promise<MotionRig | undefined>>()
/** The skeleton a motion file was recorded on. */
function sourceRig(gltf: GLTF): Promise<MotionRig | undefined> {
  let rig = sources.get(gltf)
  if (!rig) sources.set(gltf, (rig = readSource(gltf)))
  return rig
}

async function readSource({ scene, parser }: GLTF): Promise<MotionRig | undefined> {
  const bones = parser.json.extensions?.VRMC_vrm_animation?.humanoid?.humanBones as
    | Record<string, { node: number }>
    | undefined
  if (bones) {
    const nodes = new Map<string, Object3D>()
    for (const [bone, { node }] of Object.entries(bones))
      nodes.set(bone, (await parser.getDependency('node', node)) as Object3D)
    return readRig(scene, { find: (joint) => nodes.get(vrmBoneOf(joint)) })
  }
  return scene.getObjectByName('Bip01_Pelvis') || scene.getObjectByName('Bip01 Pelvis')
    ? readRig(scene)
    : mixamoRig(scene)
}
