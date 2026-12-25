import { XRVoiceButton } from './XRVoiceButton'
import { Bay07 } from './environment/Bay07'
import { OrbitControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { createXRStore, IfInSessionMode, XR, XROrigin, type XRStore } from '@react-three/xr'
import { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { JuneTalk } from '../../services/stt/useJuneTalk'
import type { SceneConfig } from './sceneTypes'
import type { useAnimationService } from '../../services/animation/useAnimationService'
import type { useEmoteService } from '../../services/emote/useEmoteService'
import type { useVisemeService } from '../../services/visemes/useVisemeService'
import type { useTTSService } from '../../services/tts/ttsService'
import { AvatarModel } from './avatar/AvatarModel'
import { setAvatarShadows } from './avatar/avatarShadows'
import { AvatarState } from './avatar/avatarState'
import { guessAvatarHead } from './avatar/headLocate'
import { isOrbAvatarSource } from './avatar/orb/orbCatalog'
import { AvatarLightingRig } from '../avatar/AvatarLightingRig'
import { isNativeShell } from '../../config/nativeShell'
import { resolveAvatarScale } from '../avatar/avatarSizing'
import { DatacenterDiorama } from './environment/DatacenterDiorama'
import { MachineRoomLight } from './environment/MachineRoomLight'
import { StudioEnvironment } from './environment/StudioEnvironment'
import { GraphicsFallback } from './GraphicsFallback'
import { VoiceListener } from './VoiceListener'
import { WebGLGate } from './WebGLGate'
import { useCameraFraming } from './useCameraFraming'
import { AdaptivePicture } from './rendering/AdaptivePicture'
import { useRendererConfig } from './rendering/useRendererConfig'
import { configureRenderer, createWebGLContext } from './rendering/RendererConfig'
import type { DeviceCapabilities, RenderQuality } from './rendering/RendererConfig'
import { desktopCamera, desktopRenderer, requestsWebGPU } from './rendering/guideRenderer'
import { PostProcessing } from './rendering/PostProcessing'
import { XREnhancements } from './rendering/XREnhancements'
import { installSoftShadows } from './rendering/softShadows'
import { installToneCurve } from './rendering/toneCurve'
import { useContextReturns } from './rendering/useContextReturns'
import { XRNotice } from './XRNotice'

installToneCurve()
installSoftShadows()

/**
 * How a scene is filmed and lit. The camera parks this far in front of the head.
 *
 * Portrait has its own distance: the lens keeps its vertical field of view, so an upright phone sees 3.2 times less of a
 * room's width than a 16:9 window. A bit further back shows more of the room and still keeps the avatar the subject. It
 * also looks down less, which would push the avatar to the bottom of a tall picture.
 */
interface EnvironmentLook {
  cameraDistance: number
  portraitCameraDistance: number
  /** Metres the look-at sits below the head bone, pitching the camera down. 0 = eyeline. */
  cameraTargetDrop: number
  portraitCameraTargetDrop: number
  /** How much of the studio's HDRI lights the scene. It is a white lightbox, far too bright for a room with its own lamps. */
  iblIntensity: number
  /** Strength of the studio's four lamps and its ambient light, which would wash out a room too. */
  rigScale: number
  /** Where the camera may go, where there are walls, a floor and a ceiling to stay inside of. */
  orbit?: { maxDistance: number; minPolarAngle: number; maxPolarAngle: number }
}

const ENVIRONMENT_LOOK: Record<NonNullable<SceneConfig['environment']>, EnvironmentLook> = {
  retrofutura: {
    cameraDistance: 2.27,
    portraitCameraDistance: 2.85,
    cameraTargetDrop: 0.195,
    portraitCameraTargetDrop: 0.12,
    iblIntensity: 0.36,
    rigScale: 0.63
  },
  none: {
    cameraDistance: 0.5,
    // Leave room for idle head motion and for the chat log above the eyes.
    portraitCameraDistance: 1.46,
    cameraTargetDrop: 0,
    portraitCameraTargetDrop: 0,
    iblIntensity: 1,
    rigScale: 1
  },
  'datacenter-1970s': {
    cameraDistance: 1.25,
    portraitCameraDistance: 1.35,
    cameraTargetDrop: 0.2,
    // The face stays below the chat log, which grows down from the top of a phone.
    portraitCameraTargetDrop: -0.07,
    // It has its own light, see MachineRoomLight.
    iblIntensity: 1,
    rigScale: 1,
    orbit: { maxDistance: 3, minPolarAngle: 1.1, maxPolarAngle: 1.75 }
  }
}

interface Scene3DProps {
  talk?: JuneTalk
  sceneConfig: SceneConfig
  visemeService?: ReturnType<typeof useVisemeService>
  emoteService?: ReturnType<typeof useEmoteService>
  animationService?: ReturnType<typeof useAnimationService>
  ttsService?: ReturnType<typeof useTTSService>
  setXRStore?: (store: XRStore) => void
  onSceneActionsReady?: (actions: SceneActions) => void
}

export interface SceneActions {
  recenter: () => void
  scaleBy: (delta: number) => void
  resetScale: () => void
}

const SceneContent = ({
  sceneConfig,
  talk,
  visemeService,
  emoteService,
  animationService,
  ttsService,
  store,
  quality,
  startQuality,
  capabilities,
  worldGroupRef,
  worldScale,
  setRecenterHandler
}: Scene3DProps & { store: XRStore; quality: RenderQuality; startQuality: RenderQuality | null; capabilities: DeviceCapabilities; worldGroupRef: React.RefObject<THREE.Group | null>; worldScale: number; setRecenterHandler?: (fn: () => void) => void }) => {
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls> | null>(null)
  const { camera, gl, size: viewportSize } = useThree()
  const contextReturns = useContextReturns()
  const inXR = camera === gl.xr?.getCamera()
  const drawsWithWebGPU = 'isWebGPURenderer' in gl
  const look = ENVIRONMENT_LOOK[sceneConfig.environment ?? 'none']
  const bay = sceneConfig.environment === 'retrofutura'
  // Portrait is decided by the drawing buffer, not by a user-agent guess: the capture films
  // 1280x720 and 360x640 through the same browser build, so a UA check would call both
  // desktop and stage the 9:16 cut as a cropped 16:9.
  const isPortrait = viewportSize.height > viewportSize.width
  // On a phone lying on its side the logo covers a quarter of the picture, and the face has to stay below it. June's tour
  // shows no logo.
  const isShort = !isPortrait && !bay && viewportSize.height < 500
  const cameraDistance = isPortrait ? look.portraitCameraDistance : look.cameraDistance
  const cameraTargetDrop = isPortrait ? look.portraitCameraTargetDrop : look.cameraTargetDrop * (isShort ? 0.3 : 1)
  const shift = !isPortrait && bay ? -0.24 : 0

  // The room is already drawn while the avatar is loading
  const standIn = useMemo(() => {
    const isVRM = AvatarState.get().selectedModel.toLowerCase().endsWith('.vrm')
    return guessAvatarHead({ isVRM, cameraDistance, cameraTargetDrop })
  }, [cameraDistance, cameraTargetDrop])
  const { target: camTarget, frameHead, recenter, origin } = useCameraFraming(
    inXR ? null : camera, controlsRef, worldGroupRef, standIn, sceneConfig, shift
  )

  const inMachineRoom = sceneConfig.environment === 'datacenter-1970s'
  const [isToon, setIsToon] = useState(false)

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
      configureRenderer(
        gl as THREE.WebGLRenderer,
        capabilities,
        inMachineRoom ? { ...quality, toneMapping: THREE.CustomToneMapping } : quality
      )
    }
  }, [gl, quality, capabilities, inMachineRoom])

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

  // Determine shadow settings based on quality
  const shadowMapSize = quality?.shadowMapSize || 1024
  const useShadows = quality?.useShadows !== false
  // Not the quality of the moment: the glow would change its strength each time the shadows come or go.
  const effectsQuality = startQuality ?? quality

  // An avatar that came before the shadows were on takes part from now on. One that comes later does so by itself.
  const avatarRef = useRef<THREE.Group>(null)
  useEffect(() => {
    const drawnInCode = isOrbAvatarSource(AvatarState.get().selectedModel)
    if (useShadows && avatarRef.current && !drawnInCode) setAvatarShadows(avatarRef.current, quality.avatarSelfShadows)
  }, [useShadows, quality.avatarSelfShadows])

  return (
    <XR store={store}>
      {/* It reads the state of a WebGL context. A WebGPU trial keeps the picture that it started with. */}
      {startQuality && !drawsWithWebGPU && (
        <AdaptivePicture quality={startQuality} avatar={avatarRef} animation={animationService?.state} />
      )}
      <XROrigin {...origin}>
        <XRNotice />
      </XROrigin>
      {talk && <XRVoiceButton talk={talk} />}
      {inXR && <VoiceListener />}
      {!inXR && (
        <OrbitControls
          ref={controlsRef}
          // Bay transitions update the live orbit target alongside the camera every frame.
          {...(bay ? {} : { target: camTarget })}
          enablePan={true}
          enableZoom={true}
          enableRotate={true}
          minDistance={bay ? 0.5 : 1}
          maxDistance={10}
          {...look.orbit}
        />
      )}

      {sceneConfig.lightingPreset ? (
        <AvatarLightingRig preset={sceneConfig.lightingPreset} />
      ) : inMachineRoom ? (
        <MachineRoomLight
          key={contextReturns}
          castShadow={useShadows}
          mapSize={shadowMapSize}
          figure={resolveAvatarScale(sceneConfig.avatarSize) * worldScale}
          toon={isToon}
        />
      ) : (
        <>
          {/* Enhanced lighting setup with quality-based shadows.
              Every intensity here is scaled by the environment's rigScale — 1 for the plain
              studio viewport, so those numbers are untouched. */}
          <ambientLight intensity={0.5 * look.rigScale} color={0xffffff} />
          <directionalLight
            position={[3, 5, 5]}
            intensity={1.5 * look.rigScale}
            color={0xffffff}
            castShadow={useShadows}
            shadow-mapSize={[shadowMapSize, shadowMapSize]}
            shadow-bias={-0.0002}
            shadow-normalBias={0.01}
            shadow-camera-near={0.5}
            shadow-camera-far={15}
            // As wide as the avatar: over a wider area the shadow map is so coarse that faces and clothes shade themselves
            // in stripes.
            shadow-camera-left={-1.4 * worldScale}
            shadow-camera-right={1.4 * worldScale}
            shadow-camera-top={2.2 * worldScale}
            shadow-camera-bottom={-0.8 * worldScale}
            onUpdate={(light) => light.shadow.camera.updateProjectionMatrix()}
          />
          <directionalLight position={[-3, 3, 2]} intensity={0.6 * look.rigScale} color={0xeeeeff} />
          <directionalLight position={[0, 3, -5]} intensity={0.4 * look.rigScale} color={0xffeedd} />
          <directionalLight position={[0, -2, 2]} intensity={0.3 * look.rigScale} color={0xffffff} />
          <StudioEnvironment key={contextReturns} intensity={look.iblIntensity} />
        </>
      )}

      {/* XR enhancements for VR/AR */}
      <XREnhancements enabled={true} showGrid={false} />

      {/* A contact shadow needs something to fall on. This plane is invisible
          except for what the avatar casts onto it (ShadowMaterial writes only
          shadow), so the studio viewport keeps its transparent background while
          the figure stops floating. Skipped when shadows are off — a mesh that
          can never darken is just an extra draw call. */}
      {useShadows && (
        // 4 mm above the floor of a room. At the same height the two would tear the shadow into stripes.
        <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
          <planeGeometry args={[8, 8]} />
          <shadowMaterial transparent opacity={0.32} />
        </mesh>
      )}

      <group ref={worldGroupRef} scale={worldScale}>
        {sceneConfig.environment === 'retrofutura' && <Bay07 />}
        {inMachineRoom && (
          // In AR the companion stands in the person's own room.
          <IfInSessionMode deny="immersive-ar">
            <DatacenterDiorama small={!quality.useSSAO} />
          </IfInSessionMode>
        )}
        <group ref={avatarRef} scale={resolveAvatarScale(sceneConfig.avatarSize)}>
          <AvatarModel
            visemeService={visemeService}
            emoteService={emoteService}
            animationService={animationService}
            ttsService={ttsService}
            onHeadLocated={frameHead}
            onToonShaded={setIsToon}
            presenter={bay}
            cameraDistance={cameraDistance}
            cameraTargetDrop={cameraTargetDrop}
            // Only a headset puts the person in the room with the voice. On a screen
            // HRTF just makes a centred figure sound off-axis.
            spatialAudio={inXR}
            selfShadows={quality.avatarSelfShadows}
            // Bay 07 has a close-up from 0.7 m. A phone, whose picture is smaller, has enough for that already.
            pixelsPerMetre={quality.avatarPixelsPerMetre / (bay && (capabilities.isDesktop || capabilities.isTablet) ? 0.7 : 1)}
            drawnDetail={quality.drawnDetail}
            inRoom={(sceneConfig.environment ?? 'none') !== 'none'}
          />
        </group>
      </group>

      {/* Post-processing effects for enhanced visuals */}
      <PostProcessing
        // Not in a headset, and not with WebGPU, which the composer cannot use. Not in the machine room either: the composer
        // draws into its own buffers, where three applies no tone curve, so everything brighter than 1 on a face is cut off
        // to white. The room's glow is painted in already.
        enabled={!inXR && !drawsWithWebGPU && !inMachineRoom}
        quality={effectsQuality.useShadows ? 'high' : effectsQuality.useFXAA ? 'medium' : 'low'}
        isMobile={capabilities ? !capabilities.isDesktop : false}
      />
    </XR>
  )
}

const Scene3DComponent = ({ talk, sceneConfig, visemeService, emoteService, animationService, ttsService, setXRStore, onSceneActionsReady }: Scene3DProps) => {
  // The XR store is an external state container. Recreating it on every render
  // makes the parent callback fire again, which recreates the store and can
  // spiral into a maximum-update-depth loop in the canonical app.
  // The emulator starts on any page served from localhost, and every native shell is. Left on, it
  // rewrites the user agent and the layout inside the app. A shell has no WebXR to emulate anyway.
  // In a WebGPU trial it would pass for a headset, and those stay with WebGL (see guideRenderer).
  const store = useMemo(() => createXRStore(isNativeShell() || requestsWebGPU() ? { emulate: false } : undefined), [])
  const { capabilities, quality, startQuality } = useRendererConfig()
  const worldGroupRef = useRef<THREE.Group>(null)
  const recenterSceneRef = useRef<(() => void) | undefined>(undefined)
  const [worldScale, setWorldScale] = useState(1)
  const [trialCamera] = useState(desktopCamera)

  useEffect(() => {
    if (setXRStore) {
      setXRStore(store)
    }
  }, [setXRStore, store])

  useEffect(() => {
    if (!onSceneActionsReady) return
    const actions: SceneActions = {
      recenter: () => {
        recenterSceneRef.current?.()
        // XROrigin follows the reset view. Zeroing it would put the viewer inside the rig.
        setWorldScale(1)
      },
      scaleBy: (delta: number) => {
        setWorldScale((prev) => {
          const next = Math.min(2, Math.max(0.5, prev + delta))
          return next
        })
      },
      resetScale: () => {
        setWorldScale(1)
      }
    }
    onSceneActionsReady(actions)
  }, [onSceneActionsReady])

  if (!capabilities || !quality || !capabilities.hasWebGL2) return <GraphicsFallback />

  // Create context based on capabilities
  const glConfig = createWebGLContext(capabilities, quality)
  const desktopGPU = capabilities.isDesktop && sceneConfig.environment === 'retrofutura' && requestsWebGPU()

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <Canvas        
        camera={desktopGPU ? trialCamera : { position: [0, 1.6, 3], fov: 50 }}
        style={{ background: 'transparent' }}
        // By name: for `true` the canvas asks three for a kind of shadow it no longer has, and gets hard, jagged edges. Also
        // while they are off, because the shaders are made for one kind, and would all be made again.
        shadows={{ enabled: quality.useShadows, type: THREE.PCFShadowMap }}
        dpr={quality.pixelRatio}
        gl={desktopGPU ? desktopRenderer(glConfig) : glConfig}
        onCreated={(state) => {
          state.gl.domElement.dataset.renderer ??= 'webgl2'
          // `firstHitOnly` is a three-mesh-bvh extension, not part of three's Raycaster type.
          ;(state.raycaster as THREE.Raycaster & { firstHitOnly?: boolean }).firstHitOnly = true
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
        {/* What has no boundary of its own, such as the studio's light, waits for its file here. Left to the Canvas, the
            wait would suspend the page around it too, and a tap there, such as on Mic, could be lost. */}
        <Suspense fallback={null}>
          <SceneContent
            talk={talk}
            sceneConfig={sceneConfig}
            visemeService={visemeService}
            emoteService={emoteService}
            animationService={animationService}
            ttsService={ttsService}
            store={store}
            quality={quality}
            startQuality={startQuality}
            capabilities={capabilities}
            worldGroupRef={worldGroupRef}
            worldScale={worldScale}
            setRecenterHandler={(fn) => {
              recenterSceneRef.current = fn
            }}
          />
        </Suspense>
      </Canvas>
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
