import { addEffect, type RootState, useStore } from '@react-three/fiber'
import { useEffect, type RefObject } from 'react'
import type * as THREE from 'three'

import type { AnimationState } from '../../../services/animation/animationTypes'
import { PictureGovernor } from './pictureGovernor'
import { PictureState, pictureLevels, placeOf, rememberedPicture, rememberPicture, workOf } from './pictureLevels'
import type { RenderQuality } from './RendererConfig'
import { startShaders } from './startShaders'

/** Milliseconds until a level that was too much on the last visit is tried again. */
const SECOND_CHANCE = 60_000

/** Whether there is an avatar in the picture. While one is loaded, the whole scene is hidden. */
const isShown = (avatar: THREE.Object3D | null) => {
  if (!avatar?.children.some((child) => child.visible)) return false
  for (let part: THREE.Object3D | null = avatar; part; part = part.parent) if (!part.visible) return false
  return true
}

/**
 * Starts on the shaders for a picture with shadows, or for one without, while it goes on as it is. Left until they are needed,
 * they stop it. What counts for them is how many lamps throw a shadow, not which.
 */
const prepareShaders = ({ gl, scene, camera, internal }: RootState, shadows: boolean) => {
  const lamp = scene.getObjectByProperty('isDirectionalLight', true) as THREE.DirectionalLight | undefined
  if (!lamp) return
  gl.shadowMap.enabled = lamp.castShadow = shadows
  // Above 0 it is not the canvas that draws the scene, but the effects.
  startShaders(gl, scene, camera, scene, internal.priority > 0)
  gl.shadowMap.enabled = lamp.castShadow = !shadows
}

const shadersReady = ({ info }: THREE.WebGLRenderer) =>
  ((info.programs ?? []) as unknown as { isReady(): boolean }[]).every((program) => program.isReady())

interface AdaptivePictureProps {
  /** What this kind of device starts with. */
  quality: RenderQuality
  /** What holds the avatar. */
  avatar: RefObject<THREE.Object3D | null>
  /** Has the mixer of the avatar that is shown. */
  animation?: Pick<AnimationState, 'mixer'>
}

/**
 * Lets the picture follow what the device can really draw, see PictureGovernor. Belongs inside the canvas and shows nothing.
 *
 * The pixel ratio changes right before a frame is drawn: a canvas is empty once its size has changed, and at any other time it
 * could be seen like that.
 */
export function AdaptivePicture({ quality, avatar, animation }: AdaptivePictureProps) {
  const store = useStore()

  useEffect(() => {
    let [width, height, screenRatio, things] = [0, 0, 0, 0]
    let levels = [PictureState.get() ?? { pixelRatio: quality.pixelRatio, shadows: quality.useShadows }]
    let preparing = false
    let saved = ''
    const governor = new PictureGovernor([1], 0, rememberedPicture()?.full ? performance.now() + SECOND_CHANCE : 0)

    const show = () => {
      const state = store.getState()
      const { size, setDpr, setSize } = state
      const level = levels[governor.level]
      const shadows = PictureState.get()?.shadows ?? false
      preparing = level.shadows !== shadows
      if (preparing) prepareShaders(state, level.shadows)
      PictureState.set({ pixelRatio: level.pixelRatio, shadows })
      setDpr(level.pixelRatio)
      // The effects of the studio take their size from this alone, not from the pixel ratio.
      setSize(size.width, size.height, size.top, size.left)
    }

    return addEffect((now) => {
      const { gl, size } = store.getState()
      // Without its context nothing is drawn, which takes no time at all.
      if (gl.xr.isPresenting || gl.getContext().isContextLost()) return governor.pause(now)

      if (size.width !== width || size.height !== height || window.devicePixelRatio !== screenRatio) {
        ;({ width, height } = size)
        screenRatio = window.devicePixelRatio
        const [before, best] = [levels[governor.level], governor.level > 0 && governor.level === levels.length - 1]
        levels = pictureLevels(quality, screenRatio, width, height)
        const place = best ? levels.length - 1 : placeOf(before, levels)
        governor.setLevels(levels.map((level) => workOf(level, width, height)), place, now)
        if (levels[place].pixelRatio !== before.pixelRatio || levels[place].shadows !== before.shadows) show()
      }

      // Something is loaded, or was, or is no longer needed. That takes time of its own. So does each clip that is fitted to
      // the avatar once it is shown, and on a slow phone thirty of them look like a picture that is too much.
      const { memory, programs } = gl.info
      const clips = animation?.mixer?.stats.actions.total ?? 0
      const count = memory.textures + memory.geometries + (programs?.length ?? 0) + clips
      if (count !== things || preparing || !isShown(avatar.current)) governor.pause(now)
      things = count
      if (preparing && shadersReady(gl)) {
        preparing = false
        PictureState.set(levels[governor.level])
      }

      if (governor.frame(now)) {
        show()
        const { pixelRatio, shadows } = levels[governor.level]
        console.log(`Picture: pixel ratio ${+pixelRatio.toFixed(2)}, ${shadows ? 'with' : 'without'} shadows`)
      }

      if (governor.proven === undefined) return
      const picture = { ...levels[governor.proven], full: governor.isFull(now) }
      const text = JSON.stringify(picture)
      if (text !== saved) rememberPicture(picture)
      saved = text
    })
  }, [store, quality, avatar, animation])

  return null
}
