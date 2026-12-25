import { VRMUtils } from '@pixiv/three-vrm'
import type * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

import { texturesOf } from './avatarTextures'

/** By the address of a model: how many avatars have chosen it, and the model itself once one of them shows it. */
const chosen = new Map<string, { avatars: number; model?: THREE.Object3D }>()

const entryOf = (source: string) => {
  const entry = chosen.get(source) ?? { avatars: 0 }
  chosen.set(source, entry)
  return entry
}

const free = (model: THREE.Object3D) => {
  const textures = new Set<THREE.Texture>()
  model.traverse((child) => {
    for (const texture of [(child as THREE.Mesh).material ?? []].flat().flatMap(texturesOf)) textures.add(texture)
  })
  VRMUtils.deepDispose(model)
  // three.js draws all shadows with one material, which keeps the last picture it was given. A texture of version 0 is
  // not sent to the graphics card, so the picture is not missed there once it is closed.
  for (const texture of textures) texture.version = 0
  // Otherwise the browser keeps the decoded pictures until it next clears up. On a phone that can be too late: with a few
  // avatars looked at one after the other, they took 125 MB.
  const pictures = new Set([...textures].map(({ source }) => source.data as Partial<ImageBitmap> | null))
  for (const picture of pictures) picture?.close?.()
}

/**
 * Marks a model as chosen, before it is loaded. The function it returns ends that. Once no avatar wants the model any more,
 * `forget` takes it from the loader, and its textures, meshes and pictures are freed. Without this every avatar that was
 * looked at stays, at about 120 MB each on a desktop, until the page is closed.
 */
export const holdModel = (source: string, forget: () => void) => {
  const entry = entryOf(source)
  entry.avatars++
  return () => {
    entry.avatars--
    // React's StrictMode unmounts and mounts each new component once, so look again when that is over.
    setTimeout(() => {
      if (entry.avatars > 0 || chosen.get(source) !== entry) return
      chosen.delete(source)
      forget()
      if (entry.model) free(entry.model)
    })
  }
}

/** Names the model that was loaded from an address, so that it is freed when nobody holds that address any more. */
export const showModel = (source: string, model: THREE.Object3D) => {
  entryOf(source).model = model
}

/**
 * Lets go of the file a model or a clip was read from: its raw bytes and every piece unpacked from them, which the loader
 * would keep for as long as the page holds the model. What the model itself uses stays. Call it once the file is read.
 */
export const forgetFile = ({ parser }: Pick<GLTF, 'parser'>) => {
  // The parser's types leave its cache out.
  const { cache } = parser as unknown as { cache: { removeAll: () => void } }
  cache.removeAll()
  // The first holds the raw bytes, the others the meshes and pictures as they were before the avatar was made ready.
  Object.assign(parser, { extensions: {}, primitiveCache: {}, nodeCache: {}, sourceCache: {}, textureCache: {} })
}
