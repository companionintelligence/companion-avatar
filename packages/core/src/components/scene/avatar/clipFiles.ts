import { VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation'
import { FileLoader } from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/** What a clip is made from: the animations of its file, and the joints they were recorded on. */
export type ClipFile = Pick<GLTF, 'animations' | 'scene' | 'userData'>

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register((parser) => new VRMAnimationLoaderPlugin(parser))

const bytes = new FileLoader().setResponseType('arraybuffer')

const read = async (path: string, turn?: () => Promise<void>): Promise<ClipFile> => {
  const file = (await bytes.loadAsync(path)) as ArrayBuffer
  await turn?.()
  // Without the loader's own copy of the file, which it would keep as long as this
  const { animations, scene, userData } = await loader.parseAsync(file, '')
  return { animations, scene, userData }
}

const files = new Map<string, Promise<ClipFile>>()
const failed = new Set<string>()

/**
 * Loads the file of a clip, once however many clips and avatars need it. The promise is the same for everyone who asks, so
 * React can wait for it. That also holds for one that failed, or React would ask for the file again and again.
 *
 * `turn` is waited for once the file has arrived. Reading it takes longer than fitting the clip in it to an avatar, so while
 * an avatar is shown it should have a frame of its own.
 */
export const loadClipFile = (path: string, turn?: () => Promise<void>): Promise<ClipFile> => {
  let file = files.get(path)
  if (!file) {
    file = read(path, turn)
    file.catch(() => failed.add(path))
    files.set(path, file)
  }
  return file
}

/** Forgets the files that failed to load, so that the next avatar that needs them asks for them again. */
export const forgetFailedClips = () => {
  for (const path of failed) files.delete(path)
  failed.clear()
}
