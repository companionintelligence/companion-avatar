/**
 * Takes the place of the app's useRendererConfig in the test page's build (vite.bench.config.ts). It hands on what the app
 * chooses for the device, but with the pixel ratio and the shadows a measurement asks for.
 */
import { createSimpleStore } from '@hexafield/simple-store'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { useEffect, useMemo } from 'react'
import type { RenderQuality } from '../../../../packages/core/src/components/scene/rendering/RendererConfig'
import { useRendererConfig as useAppRendererConfig } from '../../../../packages/core/src/components/scene/rendering/useRendererConfig'
import type { Setting } from './plan'

export const SettingState = createSimpleStore({
  /** The setting to draw with. Until a measurement asks for one it is the app's own. */
  asked: null as Setting | null,
  /** What the app chose for this device. Known once the scene is there. */
  own: null as RenderQuality | null
})

/** What the app starts with on this device. */
export const appSetting = (): Setting | undefined => {
  const { own } = SettingState.get()
  return own ? { ratio: own.pixelRatio, shadows: own.useShadows } : undefined
}

export const useRendererConfig: typeof useAppRendererConfig = () => {
  const app = useAppRendererConfig()
  const own = app.quality
  const [{ asked }] = useSimpleStore(SettingState)
  useEffect(() => SettingState.set((state) => ({ ...state, own })), [own])
  const quality = useMemo(
    () => (own && asked ? { ...own, pixelRatio: asked.ratio, useShadows: asked.shadows } : own),
    [own, asked]
  )
  // An app that fits the picture to the device while it runs begins with `startQuality`. Without one it leaves the picture as
  // it is, which a measurement needs.
  return { ...app, quality, startQuality: null }
}
