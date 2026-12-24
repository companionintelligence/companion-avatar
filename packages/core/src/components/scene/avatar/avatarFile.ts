import { MToonMaterialLoaderPlugin, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm'
import { MToonNodeMaterial } from '@pixiv/three-vrm/nodes'
import { useLoader } from '@react-three/fiber'
import { useEffect, useLayoutEffect } from 'react'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js'

import { requestsWebGPU } from '../../../utils/useHasWebGPU'
import { AvatarState } from './avatarState'
import { turnToFront } from './headLocate'
import { isOrbAvatarSource } from './orb/orbCatalog'

/** The avatar whose file was asked for last, until it is on screen. */
let coming: string | undefined

/** Forgets a file, so that it leaves memory, or can be asked for again after a failure. */
export const forgetAvatarFile = (path: string) => useLoader.clear(GLTFLoader, path)

/** Somebody who skims through the picker passes many avatars over before they are there. None of them is kept. */
function passOver(wanted: string) {
  if (coming && coming !== wanted) forgetAvatarFile(coming)
  coming = undefined
}

const reading = (path: string, nodeBased: boolean) => (loader: GLTFLoader) => {
  passOver(path)
  coming = path
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register((parser: GLTFParser) => {
    if (!nodeBased) return new VRMLoaderPlugin(parser)
    const mtoonMaterialPlugin = new MToonMaterialLoaderPlugin(parser, { materialType: MToonNodeMaterial })
    return new VRMLoaderPlugin(parser, { mtoonMaterialPlugin })
  })
}

/**
 * The model file of an avatar, read. Whoever asks waits in Suspense until it is there. `nodeBased` is for a
 * WebGPU renderer, which cannot draw the usual material of a drawn avatar.
 */
export function useAvatarFile(path: string, nodeBased: boolean) {
  const gltf = useLoader(GLTFLoader, path, reading(path, nodeBased))
  // A VRM says itself which way it was made, and AvatarModel goes by that.
  if (!path.toLowerCase().endsWith('.vrm')) turnToFront(gltf.scene)

  // Also when somebody returns to this avatar while the next one is still on its way.
  useLayoutEffect(() => passOver(path), [path])

  // An avatar holds tens of megabytes on the graphics chip. When another has taken its place, it lets go of them.
  useEffect(
    () => () => {
      if (AvatarState.get().selectedModel === path) return
      forgetAvatarFile(path)
      VRMUtils.deepDispose(gltf.scene)
    },
    [gltf, path]
  )
  return gltf
}

// The 3D view takes up to two seconds before it can ask for the first avatar, so that file sets out here.
const first = AvatarState.get().selectedModel
if (!isOrbAvatarSource(first) && !requestsWebGPU())
  useLoader.preload(GLTFLoader, first, reading(first, false))
