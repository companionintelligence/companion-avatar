import { useSimpleStore } from '@hexafield/simple-store/react'
import { OrbitControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { XR, type XRStore } from '@react-three/xr'
import { memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { JuneTalk } from '../../services/stt/useJuneTalk'
import type { SceneConfig } from './sceneTypes'
import type { useAnimationService } from '../../services/animation/useAnimationService'
import type { useEmoteService } from '../../services/emote/useEmoteService'
import type { useVisemeService } from '../../services/visemes/useVisemeService'
import type { useTTSService } from '../../services/tts/ttsService'
import { AvatarModel } from './avatar/AvatarModel'
import { AvatarState, nobodyHere } from './avatar/avatarState'
import { AvatarLightingRig } from '../avatar/AvatarLightingRig'
import { isNativeShell } from '../../config/nativeShell'
import { resolveAvatarScale } from '../avatar/avatarSizing'
import { characterName } from '../../services/characters'
import { awaitAvatar, direct, enterStage, leaveStage } from '../../services/stage'
import { sceneFor } from './environment/scenes'
import { Room } from './environment/scenes/rooms'
import { EnvironmentBoundary, StudioEnvironment } from './environment/StudioEnvironment'
import { GraphicsFallback } from './GraphicsFallback'
import { Scene3DNotice } from './Scene3DNotice'
import { WebGLGate } from './WebGLGate'
import { farthest } from './stage/clearance'
import { Onlooker } from './stage/onlooker'
import { Stage } from './stage/Stage'
import { useCameraFraming } from './useCameraFraming'
import { useRendererConfig } from './rendering/useRendererConfig'
import { configureRenderer, createWebGLContext } from './rendering/RendererConfig'
import type { DeviceCapabilities, RenderQuality } from './rendering/RendererConfig'
import { requestsWebGPU } from '../../utils/useHasWebGPU'
import { desktopRenderer } from './rendering/guideRenderer'
import { PostProcessing } from './rendering/PostProcessing'
import { XREnhancements } from './rendering/XREnhancements'
import { Headset } from './xr/Headset'
import { PhoneBar } from './xr/PhoneBar'
import { headset } from './xr/link'
import { createHeadsetStore, useHeadset } from './xr/headsetStore'

interface Scene3DProps {
  talk?: JuneTalk
  sceneConfig: SceneConfig
  visemeService?: ReturnType<typeof useVisemeService>
  emoteService?: ReturnType<typeof useEmoteService>
  animationService?: ReturnType<typeof useAnimationService>
  ttsService?: ReturnType<typeof useTTSService>
  setXRStore?: (store: XRStore) => void
  onSceneActionsReady?: (actions: SceneActions) => void
  webGPUEnabled: boolean
}

export interface SceneActions {
  recenter: () => void
  /** The avatar grows or shrinks by one step, and the room around it stays as it is. */
  resize: (size: 'bigger' | 'smaller') => void
}

/** Says that what is beside it has loaded, or has failed to. */
const Arrived = ({ then }: { then: (arrived: true) => void }) => {
  useEffect(() => then(true), [then])
  return null
}

const SceneContent = ({
  sceneConfig,
  talk,
  visemeService,
  emoteService,
  animationService,
  ttsService,
  store,
  webGPUEnabled,
  quality,
  capabilities,
  worldGroupRef,
  setRecenterHandler,
  onArrived
}: Scene3DProps & { store: XRStore; quality: RenderQuality; capabilities: DeviceCapabilities; worldGroupRef: React.RefObject<THREE.Group | null>; setRecenterHandler?: (fn: () => void) => void; onArrived: (arrived: true) => void }) => {
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls> | null>(null)
  const { camera, gl, size: viewportSize } = useThree()
  const inXR = camera === gl.xr?.getCamera()
  const real = useHeadset(store, ({ mode }) => mode === 'immersive-ar')
  const isPortrait = viewportSize.height > viewportSize.width
  const scene = sceneFor(sceneConfig.environment)
  const { look } = scene
  // The scene's own light would be wrong in the visitor's room, which nothing here can match. Plain light,
  // a little below a studio's, is right most often.
  const [rigScale, iblIntensity] = real ? [0.7, 0.32] : [look.rigScale, look.iblIntensity]
  const lightRef = useRef<THREE.DirectionalLight>(null)
  const shadowRef = useRef<THREE.Mesh>(null)
  const onlooker = useMemo(() => new Onlooker(), [])
  const { frameHead, recenter, headHeight } = useCameraFraming(
    inXR ? null : camera, controlsRef, worldGroupRef, sceneConfig, isPortrait ? 0 : (look.shift ?? 0), onlooker
  )

  // Configure renderer on mount with quality settings.
  //
  // Uses the `capabilities` prop rather than re-deriving it. This used to build a
  // second, partial copy inline — re-sniffing the user agent and asserting
  // `hasWebGL2: true` and `maxTextureSize: 2048` whatever the context actually
  // reported — so the renderer was configured from different facts than the ones
  // that chose `quality`. The detected object is already passed in and now also
  // carries isSoftwareRenderer.
  useEffect(() => {
    if (gl && quality) {
      configureRenderer(gl as THREE.WebGLRenderer, { ...capabilities, hasWebGPU: webGPUEnabled }, quality)
    }
  }, [gl, quality, webGPUEnabled, capabilities])

  useEffect(() => {
    if (!setRecenterHandler) return
    setRecenterHandler(() => {
      recenter()
      if (worldGroupRef.current) {
        worldGroupRef.current.position.set(0, 0, 0)
        worldGroupRef.current.rotation.set(0, 0, 0)
      }
    })
  }, [recenter, setRecenterHandler, worldGroupRef])

  // Here and not in the stage, which is hidden while a character loads, and that is no reason to clear it. Nor to
  // miss an order: what there is here to ask for is known before the character is there.
  useLayoutEffect(() => {
    enterStage(scene.stage)
    return leaveStage
  }, [scene.stage])
  const nobody = nobodyHere(useSimpleStore(AvatarState)[0])
  useLayoutEffect(() => {
    awaitAvatar(!nobody)
    return () => awaitAvatar(false)
  }, [nobody])

  // Determine shadow settings based on quality
  const shadowMapSize = quality?.shadowMapSize || 1024
  const useShadows = quality?.useShadows !== false

  return (
    <XR store={store}>
      <Headset talk={talk} stage={scene.stage} headHeight={headHeight} />
      {!inXR && (
        // What it looks at is not a prop: it moves with the avatar, and useCameraFraming sets it. The stage sets how
        // far off and how far down the visitor can go from there.
        <OrbitControls
          ref={controlsRef}
          enablePan={true}
          enableZoom={true}
          enableRotate={true}
          minDistance={look.closest ?? 1}
          maxDistance={farthest}
        />
      )}

      {sceneConfig.lightingPreset ? (
        <AvatarLightingRig preset={sceneConfig.lightingPreset} />
      ) : (
        <>
          {/* Enhanced lighting setup with quality-based shadows.
              Every intensity here is scaled by the environment's rigScale — 1 for the plain
              studio viewport, so those numbers are untouched. */}
          <ambientLight intensity={0.5 * rigScale} color={0xffffff} />
          <directionalLight
            ref={lightRef}
            position={[3, 5, 5]}
            intensity={1.5 * rigScale}
            color={0xffffff}
            castShadow={useShadows}
            shadow-mapSize={[shadowMapSize, shadowMapSize]}
            shadow-bias={-0.0001}
            // Without this a round face throws dotted rings of shadow on itself.
            shadow-normalBias={0.02}
            shadow-camera-near={0.5}
            shadow-camera-far={15}
            shadow-camera-left={-5}
            shadow-camera-right={5}
            shadow-camera-top={5}
            shadow-camera-bottom={-5}
          />
          <directionalLight position={[-3, 3, 2]} intensity={0.6 * rigScale} color={0xeeeeff} />
          <directionalLight position={[0, 3, -5]} intensity={0.4 * rigScale} color={0xffeedd} />
          <directionalLight position={[0, -2, 2]} intensity={0.3 * rigScale} color={0xffffff} />
          <StudioEnvironment intensity={iblIntensity} />
        </>
      )}

      {/* XR enhancements for VR/AR */}
      <XREnhancements enabled={true} showGrid={false} />

      {/* A contact shadow needs something to fall on. This plane is invisible
          except for what the avatar casts onto it (ShadowMaterial writes only
          shadow), so the studio viewport keeps its transparent background while
          the figure stops floating. Skipped when shadows are off — a mesh that
          can never darken is just an extra draw call. It goes along under a
          walking avatar, just above any floor the room has. A real room has light
          of its own, and a soft spot under the feet suits any of it. */}
      {useShadows && !scene.softShadow && !real && (
        <mesh
          ref={shadowRef}
          receiveShadow
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, scene.room ? 0.002 : 0, 0]}
        >
          <planeGeometry args={[8, 8]} />
          <shadowMaterial transparent opacity={0.32} />
        </mesh>
      )}

      <group ref={worldGroupRef}>
        {/* Each waits for its own files. A file of the room that is missing takes nobody along, and while
            another avatar is on its way the room stays, as somebody in a headset is standing in it. */}
        <EnvironmentBoundary fallback={null}>
          <Suspense fallback={null}>
            <Room id={scene.id} />
          </Suspense>
        </EnvironmentBoundary>
        <Suspense fallback={null}>
          <Stage
            scene={scene}
            life={resolveAvatarScale(sceneConfig.avatarSize)}
            inXR={inXR}
            portrait={isPortrait}
            world={worldGroupRef}
            controls={controlsRef}
            onlooker={onlooker}
            recenter={recenter}
            headHeight={headHeight}
            light={lightRef}
            shadow={shadowRef}
          >
            <AvatarModel
              staged
              visemeService={visemeService}
              emoteService={emoteService}
              animationService={animationService}
              ttsService={ttsService}
              onHeadLocated={frameHead}
              cameraDistance={isPortrait ? look.portraitCameraDistance : look.cameraDistance}
              cameraTargetDrop={isPortrait ? look.portraitCameraTargetDrop : look.cameraTargetDrop}
              // NOTE: webGPUEnabled is deliberately NOT passed. It reports device
              // capability, not what is rendering, and using it to pick a node
              // material broke every VRM on any WebGPU-capable machine. The avatar
              // asks the live renderer instead.
              // Spatialise the voice only in a room, or for somebody in a headset.
              // On the flat studio bust there is nowhere for it to come from, and
              // HRTF just makes a centred figure sound off-axis.
              spatialAudio={scene.room || inXR}
              selfShadows={quality.avatarSelfShadows}
            />
          </Stage>
          <Arrived then={onArrived} />
        </Suspense>
      </group>

      {/* Post-processing effects for enhanced visuals */}
      <PostProcessing
        enabled={!inXR && !('isWebGPURenderer' in gl)}
        quality={quality?.useShadows ? 'high' : quality?.useFXAA ? 'medium' : 'low'}
        isMobile={capabilities ? !capabilities.isDesktop : false}
      />
    </XR>
  )
}

const Scene3DComponent = ({ talk, sceneConfig, visemeService, emoteService, animationService, ttsService, setXRStore, onSceneActionsReady, webGPUEnabled }: Scene3DProps) => {
  // The XR store is an external state container. Recreating it on every render
  // makes the parent callback fire again, which recreates the store and can
  // spiral into a maximum-update-depth loop in the canonical app.
  // The emulator starts on any page served from localhost, and every native shell is. Left on, it
  // rewrites the user agent and the layout inside the app. A shell has no WebXR to emulate anyway.
  const desktopGPU = sceneConfig.environment === 'retrofutura' && webGPUEnabled && requestsWebGPU()
  const store = useMemo(() => createHeadsetStore(!isNativeShell() && !requestsWebGPU()), [])
  const { capabilities, quality, isLoading } = useRendererConfig()
  const worldGroupRef = useRef<THREE.Group>(null)
  const recenterSceneRef = useRef<(() => void) | undefined>(undefined)
  const [lost, setLost] = useState(false)
  const [opened, setOpened] = useState(false)
  const [{ selectedModel }] = useSimpleStore(AvatarState)

  useEffect(() => {
    if (setXRStore) {
      setXRStore(store)
    }
  }, [setXRStore, store])

  useEffect(() => {
    if (!onSceneActionsReady) return
    onSceneActionsReady({
      // Somebody in a headset is brought round to the avatar. On the page the view goes back to it, at life size.
      recenter: () => {
        if (store.getState().session) return headset.recenter()
        direct({ do: 'size', size: 'life' })
        recenterSceneRef.current?.()
      },
      resize: (size) => void direct({ do: 'size', size })
    })
  }, [onSceneActionsReady, store])

  if (isLoading) {
    return (
      <div role="status" style={{ height: '100%', display: 'grid', placeItems: 'center' }}>
        Preparing the 3D view…
      </div>
    )
  }

  if (!capabilities || !quality || !capabilities.hasWebGL2) return <GraphicsFallback />

  // Create context based on capabilities
  const glConfig = createWebGLContext(capabilities, quality)

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <Canvas
        // One picture to a screen reader, which can do all that a tap in it does with the strip of moves.
        role="img"
        aria-label={`${characterName(selectedModel) ?? 'The avatar'} in 3D: ${sceneFor(sceneConfig.environment).label}`}
        camera={{ position: [0, 1.6, 3], fov: 50 }}
        // Out of sight until the first avatar is there, as only its head tells the camera where to stand, and
        // while the graphics chip has let go of it, when a browser may paint it white.
        style={{ background: 'transparent', opacity: opened && !lost ? 1 : 0 }}
        shadows={quality.useShadows && quality.shadowEdges}
        dpr={quality.pixelRatio}
        gl={desktopGPU && capabilities.isDesktop && capabilities.hasWebGPU ? desktopRenderer(glConfig) : glConfig}
        onCreated={(state) => {
          state.gl.domElement.dataset.renderer ??= 'webgl2'
          state.gl.domElement.addEventListener('webglcontextlost', () => setLost(true))
          state.gl.domElement.addEventListener('webglcontextrestored', () => setLost(false))
          // `firstHitOnly` is a three-mesh-bvh extension, not part of three's Raycaster type.
          ;(state.raycaster as THREE.Raycaster & { firstHitOnly?: boolean }).firstHitOnly = true
          // Additional optimizations for mobile
          if (capabilities.isMobile) {
            state.gl.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
          }
        }}
        // WebKit exposes canvas children to VoiceOver even while rendering.
        // The capability gate above handles actual WebGL failures.
        fallback={<span>3D avatar scene</span>}
        // NOTE: frameloop must stay "always" (the default). The avatar pipeline animates every
        // frame — mixer, blink, gaze, lip-sync, spring bones — none of which call invalidate().
        // Under frameloop="demand" the whole avatar froze at rest and only ticked while the
        // camera was being dragged. (Review: docs/ANIMATION-SYSTEM-REVIEW.md, C2.)
        performance={{
          min: capabilities.isMobile ? 0.5 : 0.75, // Lower threshold on mobile
          max: 1,
        }}
      >
        {/* What waits for a file in here has a Suspense of its own. This one is for whatever has not: the canvas
            would hand its wait on to the page, which then takes no press and no letter until the file is there. */}
        <Suspense fallback={null}>
          <SceneContent
            talk={talk}
            sceneConfig={sceneConfig}
            visemeService={visemeService}
            emoteService={emoteService}
            animationService={animationService}
            ttsService={ttsService}
            store={store}
            webGPUEnabled={webGPUEnabled}
            quality={quality}
            capabilities={capabilities}
            worldGroupRef={worldGroupRef}
            setRecenterHandler={(fn) => {
              recenterSceneRef.current = fn
            }}
            onArrived={setOpened}
          />
        </Suspense>
      </Canvas>
      <Scene3DNotice lost={lost} />
      <PhoneBar store={store} />
    </div>
  )
}

const Scene3DWithWebGL = (props: Scene3DProps) => (
  <WebGLGate>
    <Scene3DComponent {...props} />
  </WebGLGate>
)

// Memoize the component to prevent re-renders when services don't change
export const Scene3D = memo(Scene3DWithWebGL)
