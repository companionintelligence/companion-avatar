import { useSimpleStore } from '@hexafield/simple-store/react'
import { VRM, VRMCore, VRMLoaderPlugin, VRMUtils, MToonMaterialLoaderPlugin } from '@pixiv/three-vrm'
import { MToonNodeMaterial } from '@pixiv/three-vrm/nodes'
import { createVRMAnimationClip, VRMAnimation } from '@pixiv/three-vrm-animation'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, Suspense, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/Addons.js'
import type { GLTFParser } from 'three/examples/jsm/Addons.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'


import { mixSpeech } from '../../../services/face/neuralSpeech'
import { AvatarOptions, isFeminineAvatar, isRocketboxAvatar, JUNE } from './AvatarOptions'
import { AvatarState, useNobodyHere, useSelectedModel } from './avatarState'
import { AvatarBoundary } from './AvatarBoundary'
import { standInScene } from './avatarInScene'
import { VRM0_HEAD_OFFSET_X, locateAvatarHead, turnToFront } from './headLocate'
import { OrbAvatar } from './orb/OrbAvatar'
import { headFiles } from './orb/bodies/headFiles'
import { NeuralBody } from './NeuralBody'
import { HOLOGRAM_URL, isOrbAvatarSource, neuralBodyFor } from './orb/orbCatalog'
import { setAvatarHitShape } from './avatarHitShape'
import { fitTextures } from './avatarTextures'
import { packFaceShapes } from './faceShapes'
import { setAvatarShadows } from './avatarShadows'
import { lightByAngle } from './drawnLight'
import { keepSkinCovered } from './coveredSkin'
import { forgetFile, holdModel, showModel } from './modelMemory'
import { addBoneOffsets, removeBoneOffsets, type AddedOffsets } from './boneOffsets'
import { updateVrmFrameMotion } from './vrmFrameMotion'
import { isToonShaded, prepareVrm } from './vrmPrepare'
import { watchSpringCentresWithoutProxy } from './springCentre'
import { printShirt } from './shirtPrint'
import { bindTracksToRawBones, captureBoneRests, centreHips } from './vrmaRetarget'
import { bipedBodyTracks } from './animationTrackBinding'
import { useAvatarBody } from './avatarBody'
import { bindClip } from './motionLibrary'
import { greet } from '../stage/greet'
import { wasDrag } from '../stage/onlooker'
import { type ClipFile, forgetFailedClips, loadClipFile } from './clipFiles'
import { sendToGraphicsCard } from './sendToGraphicsCard'
import { findTwistJoints, turnTwistJoints } from './armTwist'
import { ConversationStatusState } from '../../../services/conversation/conversationStatus'
import {
  getAvatarCatalog,
  getIdleClip,
  getGreetClip,
  getClipForTap,
  updateAnimationDurations
} from '../../../services/animation/config/animationClips'
import { clipsInOrder, queueClips } from '../../../services/animation/clipQueue'
import { clipStep } from '../../../services/animation/clipStep'
import type { useAnimationService } from '../../../services/animation/useAnimationService'
import type { useEmoteService } from '../../../services/emote/useEmoteService'
import type { useVisemeService } from '../../../services/visemes/useVisemeService'
import type { useTTSService } from '../../../services/tts/ttsService'
import type { AnimationClip } from '../../../services/animation/animationTypes'
import { mannerOf } from '../../../services/animation/config/personalityConfig'
import { PersonalitySettingsState } from '../../../services/animation/personalityState'
import { talkAnalyser } from '../../../services/talk/talkService'
import { AudioLipSync } from '../../../services/visemes/audioLipSync'
import { PhonemeTimingEngine, blendAudioAndText } from '../../../services/visemes/phonemeTiming'
import { ARKIT_LIP_SYNC_TARGETS, type VisemeWeights } from '../../../services/visemes/visemeTable'
import { AvatarDynamicsEngine } from '../../../services/emote/avatarDynamics'
import { aimEyes, eyesTurn } from '../../../services/emote/modules/gazeService'
import { publishLook } from '../../../services/emote/modules/look'
import { SpringChain, detectSpringChains, type SpringBoneLike } from '@ci-avatar/engine'

/** Scratch vector for the spring solver's world<->local conversions; avoids per-frame allocation. */
const tmpVec3 = new THREE.Vector3()
import {
  DEFAULT_FACE_LAYERS,
  FACE_LAYERS,
  FaceCompositor,
  MOUTH_REGIONS,
  VRM_HUMAN_BONES,
  canonicalMorphName,
  resolveBones,
  type FaceRig,
  type NodeLike
} from '@ci-avatar/engine'
import {
  getFaceOverride,
  setActiveFaceCompositor,
  setActiveFacialRig,
  setFaceSpeechDebug
} from '../../../services/face/faceCompositorRegistry'
import { createFaceRig, NULL_FACE_RIG } from '../../../services/face/faceRigFactory'
import { ScheduledSpeechSource, selectSpeechSource } from '../../../services/face/speechSource'
import { mark as markLatency } from '../../../services/telemetry/latency'
import { setVoicePosition } from '../../../services/tts/audioGraph'
import { begin } from '../../../services/stage'
import { requestsWebGPU } from '../rendering/guideRenderer'

// Default to a fully-rigged RPM pro model (visemes + ARKit morphs) so the default
// companion lip-syncs and shows facial emotion.
const AVATAR_MODEL = AvatarOptions.Greg
const avatarOwners = new WeakMap<THREE.Object3D, symbol>()

/**
 * Grace period after an utterance's nominal end during which a text-driven
 * (graph-less) speech source still counts as speaking. Covers the slack between
 * an estimated duration and the real one without letting a stale text flag hold
 * the mouth open forever.
 */
const SPEECH_TAIL_SECONDS = 0.25

/** Has a VRM plugin also get each avatar ready to draw, once it has built it. */
const andPrepare = (plugin: VRMLoaderPlugin) => {
  const makeVrm = plugin.afterRoot.bind(plugin)
  plugin.afterRoot = async (gltf) => {
    await makeVrm(gltf)
    keepSkinCovered(gltf.scene)
    prepareVrm(gltf)
    await printShirt(gltf)
  }
  return plugin
}
watchSpringCentresWithoutProxy()
const readVRM = (parser: GLTFParser) => andPrepare(new VRMLoaderPlugin(parser))
const readVRMForNodes = (parser: GLTFParser) =>
  andPrepare(
    new VRMLoaderPlugin(parser, {
      mtoonMaterialPlugin: new MToonMaterialLoaderPlugin(parser, { materialType: MToonNodeMaterial })
    })
  )

// useLoader keeps its loader and sets it up again for every model, so these always register the same plugin.
const setUpLoader = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register(readVRM)
}
const setUpNodeLoader = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register(readVRMForNodes)
}

const isVrmSource = (model: string): boolean => model.toLowerCase().endsWith('.vrm')

const catalogOf = (model: string): Record<string, AnimationClip> =>
  getAvatarCatalog(isVrmSource(model), isFeminineAvatar(model), isRocketboxAvatar(model))

interface AvatarModelProps {
  visemeService?: ReturnType<typeof useVisemeService>
  emoteService?: ReturnType<typeof useEmoteService>
  animationService?: ReturnType<typeof useAnimationService>
  ttsService?: ReturnType<typeof useTTSService>
  onHeadLocated?: (target: [number, number, number], position: [number, number, number]) => void
  /** Told whether the avatar is drawn like a cartoon, whose flat colours need another light. */
  onToonShaded?: (toon: boolean) => void
  /** Metres to park the camera in front of the located head bone. Default 0.5 — the bust
   *  framing the studio viewport has always used. Environments that need the room in shot
   *  pass a wider value; see the comment at the call site. */
  cameraDistance?: number
  /** Metres to lower the look-at below the head bone. Default 0 — dead on the eyeline,
   *  which is right for a bust. A wider shot uses it to pitch the camera down a little,
   *  which lifts the room UP the frame and cuts the dead wall above it. */
  cameraTargetDrop?: number
  /**
   * Position the voice at the avatar's head via an HRTF panner. Off by default:
   * correct in XR and in a room, wrong for a bust on a flat viewport.
   */
  spatialAudio?: boolean
  /** Whether the avatar's meshes receive shadows. On by default; see RenderQuality.avatarSelfShadows. */
  selfShadows?: boolean
  /**
   * Whether a stage moves this avatar: it walks, sits, points and looks where the director says. Off for an
   * avatar shown by itself, which stands where it is put and looks straight ahead.
   */
  staged?: boolean
  /** How finely the screen can show the avatar; see RenderQuality. Without it the pictures keep their size. */
  pixelsPerMetre?: number
  /** How much of an avatar drawn in code this device can draw, 0..1. */
  drawnDetail?: number
  /** Whether a room is drawn behind the avatar, rather than the page. */
  inRoom?: boolean
}

const straightAhead = { pointerX: 0, pointerY: 0 }

/**
 * The clips of an avatar, bound to it, and the mixer that plays them. It waits for the clip the avatar stands with and for
 * no other: with that one it can be shown. `actions` is one object for as long as the avatar is shown and gets the other
 * clips as they arrive, once `rest` has been started. A mixer that was set up anew for each would drop the avatar back into
 * the pose it was modelled in.
 */
const useExternalAnimations = (
  animationRoot: THREE.Object3D,
  vrm: VRMCore | undefined,
  catalog: Record<string, AnimationClip>
) => {
  const standing = getIdleClip(catalog)
  const standingFile = use(loadClipFile(standing.path))

  const animations = useMemo(() => {
    const mixer = new THREE.AnimationMixer(animationRoot)
    const actions: Record<string, THREE.AnimationAction> = {}
    // The rests each clip is carried over onto the real bones, read once per model (see vrmaRetarget.ts)
    const boneRests = vrm && captureBoneRests(vrm)

    const bindVrma = (entry: AnimationClip, file: ClipFile): THREE.AnimationClip | undefined => {
      const vrmAnimation: VRMAnimation | undefined = file.userData.vrmAnimations?.[0]
      if (!vrmAnimation || !vrm || !boneRests) return undefined
      const clip = createVRMAnimationClip(vrmAnimation, vrm)
      // The clip is made for the normalized skeleton and the mixer drives the real bones: bind
      // the tracks to their names and carry each rotation over its bone's rest. Neck and head
      // tracks are dropped; the gaze service owns those.
      clip.tracks = bindTracksToRawBones(clip.tracks, boneRests).filter((track) => {
        const lower = track.name.toLowerCase()
        return !(lower.includes('neck') || lower.includes('head'))
      })
      if (entry.category === 'idle') centreHips(clip.tracks, vrm.humanoid)
      return clip
    }
    const bindGlb = (entry: AnimationClip, file: ClipFile): THREE.AnimationClip | undefined => {
      const animation = entry.fileAnimation
        ? file.animations.find(({ name }) => name === entry.fileAnimation)
        : file.animations[0]
      if (!animation) return undefined
      const clip = bindClip(animation, file.scene, animationRoot, entry.name)
      if (entry.fileAnimation) clip.tracks = bipedBodyTracks(clip.tracks)
      return clip
    }
    const add = (entry: AnimationClip, file: ClipFile) => {
      const clip = vrm ? bindVrma(entry, file) : bindGlb(entry, file)
      if (!clip) return
      clip.name = entry.name
      // The catalogue's durations are only a guess until the file is there
      updateAnimationDurations([clip])
      actions[entry.name] = mixer.clipAction(clip)
    }

    add(standing, standingFile)
    const others = clipsInOrder(catalog).filter((clip) => clip !== standing)
    return { actions, mixer, rest: queueClips(others, { load: loadClipFile, take: add }) }
  }, [animationRoot, vrm, catalog, standing, standingFile])

  const { mixer } = animations
  useFrame((_, delta) => mixer.update(clipStep(delta)))
  useEffect(() => {
    forgetFailedClips()
    return () => {
      mixer.stopAllAction()
    }
  }, [mixer])

  return animations
}

const AvatarModelComponent = ({
  visemeService,
  emoteService,
  animationService,
  ttsService,
  onHeadLocated,
  onToonShaded,
  cameraDistance = 0.5,
  cameraTargetDrop = 0,
  spatialAudio = false,
  selfShadows = true,
  staged = false,
  pixelsPerMetre
}: AvatarModelProps) => {
  const { camera: viewerCamera, gl: renderer, scene, internal } = useThree()

  const [state] = useSimpleStore(AvatarState)
  const [{ status: conversationStatus }] = useSimpleStore(ConversationStatusState)
  const morphTargetsRef = useRef<THREE.Mesh[]>([])
  const reducedMotion = useMemo(() => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), [])
  const bonesRef = useRef<Record<string, THREE.Bone>>({})
  // Secondary motion for rigs that have none of their own (i.e. everything that is not VRM).
  const springChainsRef = useRef<SpringChain[]>([])
  const avatarOwnerTokenRef = useRef<symbol | undefined>(undefined)
  if (!avatarOwnerTokenRef.current) avatarOwnerTokenRef.current = Symbol('AvatarModel')
  const ttsServiceRef = useRef(ttsService)
  ttsServiceRef.current = ttsService
  const previousBoneOffsetsRef = useRef<AddedOffsets>([])
  const twistJointsRef = useRef<ReturnType<typeof findTwistJoints>>([])
  const sceneBaseRotationRef = useRef<THREE.Euler | null>(null)
  const sceneBasePositionYRef = useRef<number | null>(null)
  const startupPlayedRef = useRef<boolean>(false)
  const headAt = useRef<[number, number, number] | null>(null)
  const [isAvatarVisible, setIsAvatarVisible] = useState<boolean>(false)

  // Real-time Audio Lip Sync and Autonomous Dynamics engines
  const lipSyncRef = useRef<AudioLipSync | null>(null)
  const phonemeEngineRef = useRef<PhonemeTimingEngine>(new PhonemeTimingEngine())
  const dynamicsEngineRef = useRef<AvatarDynamicsEngine>(new AvatarDynamicsEngine())
  // The single owner of every facial weight this avatar shows. Created once per
  // mounted avatar; the rig it writes through is rebound when the model changes.
  const compositorRef = useRef<FaceCompositor>(new FaceCompositor(DEFAULT_FACE_LAYERS))
  const faceRigRef = useRef<FaceRig>(NULL_FACE_RIG)
  const warnedUnmappedRef = useRef(false)
  const frameCounterRef = useRef(0)
  const scheduledSpeechRef = useRef(new ScheduledSpeechSource())
  const prevWeightsRef = useRef<VisemeWeights | null>(null)
  const lastTextRef = useRef<string>('')

  const { selectedModel: source, visemesEnabled, emotesEnabled, animationsEnabled, dynamicsEnabled } = state
  const bodySource = neuralBodyFor(source)
  const selectedModel = bodySource ?? source

  /**
   * Is the live renderer node-based?
   *
   * MToonNodeMaterial is a NODE material: its shader is assembled by the node
   * system and it can only be compiled by a WebGPURenderer. Selecting it was
   * gated on `webGPUEnabled`, which reports whether the DEVICE supports WebGPU
   * and whether the user left the toggle on — not on what is actually rendering.
   * The default canvas and headset paths still use WebGL. On a machine
   * where WebGPU was merely *available*, every VRM
   * loaded a node material into the WebGL program path and threw
   * `resolveIncludes: Cannot read properties of undefined (reading 'replace')`
   * on every frame — measured at 980 errors within nine seconds, with nothing
   * on screen.
   *
   * Query the active renderer so the opt-in desktop WebGPU path gets its
   * node material while WebGL2 fallback keeps the classic material.
   */
  const rendererIsNodeBased = Boolean(
    (renderer as unknown as { isWebGPURenderer?: boolean }).isWebGPURenderer
  )

  const avatarCatalog = catalogOf(selectedModel)
  // Asked for before the wait for the model, so that both are on their way at once
  void loadClipFile(getIdleClip(avatarCatalog).path)
  const gltf = useLoader(GLTFLoader, selectedModel, rendererIsNodeBased ? setUpNodeLoader : setUpLoader)

  const isVRM = isVrmSource(selectedModel)
  // A VRM says itself which way it was made, and is turned round below.
  if (!isVRM) turnToFront(gltf.scene)
  if (pixelsPerMetre) use(fitTextures(gltf.scene, pixelsPerMetre))

  useEffect(() => {
    showModel(selectedModel, gltf.scene)
    forgetFile(gltf)
  }, [selectedModel, gltf])

  const vrm = isVRM ? (gltf.userData.vrm as VRM) : undefined

  const idleClip = getIdleClip(avatarCatalog)
  const greetClip = getGreetClip(avatarCatalog)
  const avatarScene = isVRM ? vrm?.scene : gltf.scene
  const avatarRef = useRef<THREE.Object3D>(null)
  const body = useAvatarBody({
    scene: avatarScene,
    vrm,
    feminine: isFeminineAvatar(selectedModel),
    staged,
    idle: idleClip,
    animationService,
    emoteService
  })

  // R3F subscriptions can briefly outlive a suspended/retried avatar render.
  // Mark the committed scene owner so an obsolete callback cannot mutate the
  // current avatar or win the audio-lip-sync write for a frame.
  useLayoutEffect(() => {
    const object = avatarRef.current
    const owner = avatarOwnerTokenRef.current
    if (!object || !owner) return
    avatarOwners.set(object, owner)
    return () => {
      if (avatarOwners.get(object) === owner) avatarOwners.delete(object)
    }
  }, [avatarScene])

  // Before the first picture, so that no shader is made twice.
  useLayoutEffect(() => lightByAngle(vrm?.materials), [vrm])

  // Normalize a VRM once, independently of the landscape/portrait camera marks.
  useEffect(() => {
    if (isVRM && vrm?.humanoid) VRMUtils.rotateVRM0(vrm)
  }, [isVRM, vrm])

  // Read when the avatar is framed. A window that only gets lower changes it too, and has to leave the view as the visitor
  // turned it.
  const targetDrop = useRef(cameraTargetDrop)
  useLayoutEffect(() => {
    targetDrop.current = cameraTargetDrop
  }, [cameraTargetDrop])
  const hangsRight = useRef<VRM | null>(null)

  // Frame a new avatar, and frame it again once the window changes between wide and upright.
  useEffect(() => {
    if (!avatarRef.current) return
    let head: THREE.Object3D | null = null

    if (isVRM && vrm?.humanoid) {
      const normalizedBone = vrm.humanoid.getRawBone('head')
      head = normalizedBone?.node ?? null
    } else {
      avatarRef.current?.traverse((child) => {
        if (
          !head &&
          (child as THREE.Bone).isBone &&
          typeof child.name === 'string' &&
          child.name.toLowerCase().includes('head')
        ) {
          head = child
        }
      })
    }

    if (head && avatarRef.current) {
      // Measured on its feet: a head found in mid-stride or in a chair is not where the next one will be.
      if (staged) body.restore()
      const { headWorldPosition, cameraTarget, cameraPosition } = locateAvatarHead(avatarRef.current, head, {
        isVRM,
        cameraDistance,
        cameraTargetDrop: targetDrop.current
      })

      onHeadLocated?.(cameraTarget, cameraPosition)
      // The hair of a new avatar still hangs the way it did before it was turned round and moved
      if (vrm && hangsRight.current !== vrm) {
        vrm.scene.updateMatrixWorld(true)
        vrm.springBoneManager?.reset()
        hangsRight.current = vrm
      }
      headAt.current = headWorldPosition.toArray()
    }
    return standInScene()
  }, [avatarScene, body, cameraDistance, isVRM, onHeadLocated, staged, vrm])

  useLayoutEffect(() => {
    if (!avatarScene || rendererIsNodeBased) return
    const pack = () => packFaceShapes(renderer, avatarScene)
    pack()
    // Whoever takes the graphics context away, as iOS does with an app in the background, takes the shapes with it
    renderer.domElement.addEventListener('webglcontextrestored', pack)
    return () => renderer.domElement.removeEventListener('webglcontextrestored', pack)
  }, [avatarScene, renderer, rendererIsNodeBased])

  useLayoutEffect(() => {
    if (!onToonShaded || !avatarScene || !isToonShaded(avatarScene)) return
    onToonShaded(true)
    return () => onToonShaded(false)
  }, [avatarScene, onToonShaded])

  // Place the voice at the head. In XR a voice from the middle of your own
  // skull breaks presence more completely than any visual flaw; on a flat
  // desktop bust it is off, because there is no room for it to be in.
  useEffect(() => setVoicePosition(spatialAudio ? headAt.current : null), [avatarScene, spatialAudio])

  // Load external animations from animationClips.ts
  const { actions, mixer, rest } = useExternalAnimations(avatarScene as THREE.Object3D, vrm, avatarCatalog)

  // Setup animation service with R3F
  useEffect(() => {
    if (!avatarScene || !animationService || !animationsEnabled) return

    animationService.actions.setup(actions, mixer, idleClip, rest)

    let raf = 0
    const REVEAL_TIMEOUT_MS = 6000
    const reveal = () => setIsAvatarVisible(true)
    const timeout = setTimeout(reveal, REVEAL_TIMEOUT_MS)
    const gone = new AbortController()

    const revealWhenAnimating = () => {
      if (gone.signal.aborted) return
      if (Object.values(actions).some((a) => a.isRunning() && a.time > 0)) reveal()
      else raf = requestAnimationFrame(revealWhenAnimating)
    }
    const view = { renderer, camera: viewerCamera, scene, intoBuffer: internal.priority > 0, signal: gone.signal }
    // Only WebGL can be asked whether its programs are ready
    const ready = rendererIsNodeBased ? Promise.resolve() : sendToGraphicsCard(avatarScene, view)
    void ready.then(revealWhenAnimating, revealWhenAnimating)

    return () => {
      gone.abort()
      clearTimeout(timeout)
      cancelAnimationFrame(raf)
    }
  }, [animationsEnabled, animationService, actions, mixer])

  // The other clips load once the avatar stands there, so that they do not hold it up
  useEffect(() => {
    if (!isAvatarVisible) return
    rest.start()
    return rest.stop
  }, [isAvatarVisible, rest])

  // Discover all morph targets (ARKit 52, Oculus Visemes, Emotes)
  useEffect(() => {
    if (!avatarScene) return

    const morphTargets: THREE.Mesh[] = []
    const visemeDict: Record<string, number[]> = {}
    const emoteDict: Record<string, number[]> = {}
    const bones: Record<string, THREE.Bone> = {}

    avatarScene.traverse((child) => {
      // Its bounds are those of the pose it was loaded in. Sitting down takes the head out of them, and in a
      // close view the whole mesh would no longer be drawn.
      if (child instanceof THREE.SkinnedMesh) child.frustumCulled = false
      if (child instanceof THREE.Mesh && child.morphTargetDictionary && child.morphTargetInfluences) {
        morphTargets.push(child)
        Object.entries(child.morphTargetDictionary).forEach(([rawName, index]) => {
          const name = canonicalMorphName(rawName)
          if (name.startsWith('viseme_') || (ARKIT_LIP_SYNC_TARGETS as readonly string[]).includes(name) || name === 'jawOpen' || name === 'mouthOpen') {
            if (!visemeDict[name]) visemeDict[name] = []
            visemeDict[name].push(index)
          }

          if (
            name.includes('eye') ||
            name.includes('brow') ||
            name.includes('mouth') ||
            name.includes('nose') ||
            name.includes('cheek') ||
            name.includes('jaw') ||
            name.includes('Blink')
          ) {
            if (!emoteDict[name]) emoteDict[name] = []
            emoteDict[name].push(index)
          }
        })
      }

      if (child instanceof THREE.Bone) {
        bones[child.name] = child
      }
    })

    // Ground the figure. A shadow-casting key light has been configured all
    // along, but no mesh ever opted in, so nothing cast and nothing received —
    // the avatar read as a cut-out floating in front of the background rather
    // than as something standing in the scene.
    //
    // Gated on the renderer ACTUALLY having shadows enabled. Opting in
    // unconditionally makes every frame render a shadow map, and on a software
    // rasteriser (SwiftShader, which the capture suite and any GPU-blocked
    // browser use) that is not "slower" — measured, it froze the render loop at
    // five frames and never recovered. `quality.useShadows` is already false on
    // those paths; this just respects it.
    if (renderer.shadowMap?.enabled) setAvatarShadows(avatarScene, selfShadows)

    morphTargetsRef.current = morphTargets

    // Bind the face rig for THIS avatar. Chosen from what the head actually
    // exposes rather than from the file extension — a VRM with an empty
    // expression manager still has ordinary morph targets worth driving.
    const { rig, kind, facial } = createFaceRig(morphTargets, vrm, avatarScene)
    faceRigRef.current = rig
    setActiveFacialRig(facial)
    // A new head means new channels: clear the compositor's write cache so the
    // first frame on the new rig is a full write, not a diff against the old one.
    // Handing it the rig also makes this the rig a later reset() closes.
    compositorRef.current.reset(rig)
    setActiveFaceCompositor(compositorRef.current)
    if (import.meta.env?.DEV) {
      console.debug(
        `[avatar] face rig: ${kind} · tier ${facial.tier} (${facial.names.length} channels, ${morphTargets.length} morph meshes)`
      )
    }
    const compositorForThisAvatar = compositorRef.current

    // Resolve the humanoid skeleton generically. This replaced a hand-written
    // alias list that only knew the rigs in this repo's own hardcoded catalog,
    // which is why "load any avatar" was never actually true. resolveBones()
    // matches RPM, Mixamo, VRM humanoid, VRoid and underscore-suffix naming, and
    // refuses to bind `head` to an RPM "Headphones" prop.
    const nodes: THREE.Object3D[] = []
    avatarScene.traverse((child) => nodes.push(child))
    const resolved = resolveBones(nodes as unknown as NodeLike[], {
      // A VRM declares its own humanoid mapping; that beats guessing from names.
      humanoid: vrm?.humanoid
        ? (slot) => {
            const vrmName = VRM_HUMAN_BONES[slot]
            return vrmName ? (vrm.humanoid.getRawBoneNode(vrmName as never) as NodeLike | null) : null
          }
        : undefined
    })
    for (const [slot, node] of Object.entries(resolved)) {
      if (node) bones[slot] = node as unknown as THREE.Bone
    }
    // The dynamics engine addresses bones by their canonical capitalised names.
    for (const [slot, Canonical] of Object.entries({
      head: 'Head', neck: 'Neck', spine: 'Spine', spine1: 'Spine1', spine2: 'Spine2',
      leftShoulder: 'LeftShoulder', rightShoulder: 'RightShoulder',
      leftArm: 'LeftArm', rightArm: 'RightArm',
      leftForeArm: 'LeftForeArm', rightForeArm: 'RightForeArm',
      leftHand: 'LeftHand', rightHand: 'RightHand'
    })) {
      if (bones[slot] && !bones[Canonical]) bones[Canonical] = bones[slot]
    }

    bonesRef.current = bones
    setAvatarHitShape(avatarScene, bones)

    // Secondary motion for non-VRM rigs that carry dangling bones.
    //
    // Inert on the shipped roster and known to be: the GLB avatars have
    // no hair or cloth joints (their hair is a static mesh), and every rig that
    // DOES have dangling bones is a VRM, handled by its own spring-bone manager.
    // This is here for Phase 3's custom-avatar URLs — VRoid/MMD/Mixamo rigs with
    // hair joints and no solver of their own. Costs nothing when no chain is found.
    //
    // Bones an animation clip drives are excluded: the solver writes world
    // positions after the mixer has posed the skeleton, so simulating a bone the
    // clip owns makes that limb jitter.
    springChainsRef.current = []
    if (!isVRM && avatarRef.current) {
      const animatedBoneNames = new Set<string>()
      for (const clip of Object.values(actions ?? {})) {
        for (const track of clip?.getClip().tracks ?? []) {
          const dot = track.name.indexOf('.')
          animatedBoneNames.add(dot > 0 ? track.name.slice(0, dot) : track.name)
        }
      }
      const adapt = (o: THREE.Object3D): SpringBoneLike => ({
        name: o.name,
        getWorldPosition: (t: { x: number; y: number; z: number }) => {
          o.getWorldPosition(tmpVec3)
          t.x = tmpVec3.x
          t.y = tmpVec3.y
          t.z = tmpVec3.z
          return t
        },
        setWorldPosition: (v: { x: number; y: number; z: number }) => {
          tmpVec3.set(v.x, v.y, v.z)
          // The solver speaks world space; a bone's transform is local to its parent.
          if (o.parent) o.parent.worldToLocal(tmpVec3)
          o.position.copy(tmpVec3)
        },
        get children() {
          return o.children.map(adapt)
        }
      })
      const chains = detectSpringChains(adapt(avatarRef.current), animatedBoneNames)
      springChainsRef.current = chains.map((c) => new SpringChain(c))
      if (chains.length > 0) {
        console.debug(`[avatar] secondary motion: ${chains.length} spring chain(s)`)
      }
    }
    previousBoneOffsetsRef.current = []
    sceneBaseRotationRef.current = avatarScene.rotation.clone()
    sceneBasePositionYRef.current = avatarScene.position.y
    for (const bone of Object.values(bones)) {
      if (!bone.userData.initialRotation) {
        bone.userData.initialRotation = bone.rotation.clone()
      }
    }
    twistJointsRef.current = findTwistJoints(avatarScene)

    if (isVRM && vrm) {
      if (visemesEnabled && visemeService) {
        visemeService.actions.setupForVRM(vrm)
      }
      if (emotesEnabled && emoteService) {
        emoteService.actions.setupForVRM(vrm)
      }
    } else {
      if (visemesEnabled && visemeService && morphTargets.length > 0) {
        visemeService.actions.setupForMorphTargets(
          morphTargets as unknown as { morphTargetInfluences: number[] }[],
          visemeDict
        )
      }
      if (emotesEnabled && emoteService) {
        emoteService.actions.setupForMorphTargets(
          morphTargets as unknown as { morphTargetInfluences: number[] }[],
          emoteDict
        )
      }
    }

    if (emotesEnabled && emoteService) {
      emoteService.actions.setAvatarReferences({
        bones,
        node: avatarRef.current ?? undefined,
        camera: viewerCamera
      })
    }

    return () => {
      // Zero the face on the way out. Without this an unmounted avatar's last
      // expression is still sitting in the morph influences when the same cached
      // glTF scene is mounted again (models are kept by URL) and the new avatar
      // appears already mid-smile.
      compositorForThisAvatar.reset(faceRigRef.current)
      faceRigRef.current = NULL_FACE_RIG
      setActiveFaceCompositor(null)
      setActiveFacialRig(null)
    }
  }, [avatarScene, visemesEnabled, emotesEnabled, visemeService, emoteService, isVRM, vrm, viewerCamera, renderer, actions, selfShadows])

  // Startup animation sequence
  useEffect(() => {
    if (!animationsEnabled || !emotesEnabled) return
    if (!avatarScene || !actions || !mixer) return
    if (!emoteService || !animationService) return
    if (startupPlayedRef.current) return
    if (!isAvatarVisible) return

    let startupTimer: ReturnType<typeof setTimeout>
    const welcome = (looks: number) => {
      // The smile lasts as long as the greeting, and only the file says how long that is. A late greeting is left out.
      if (rest.awaits(greetClip.name)) {
        if (looks > 0) startupTimer = setTimeout(welcome, 50, looks - 1)
        return
      }
      startupPlayedRef.current = true
      // What was asked for meanwhile counts for more, whether it plays already or is still on its way
      const { currentClip } = animationService.state
      if (currentClip && currentClip.name !== idleClip.name) return
      emoteService.actions.performAction({ emotion: 'happy', relaxTime: greetClip.duration })

      animationService.actions.performAction({
        clip: greetClip,
        immediate: true,
        givesWay: true,
        loopCount: 1,
        blendTime: 300
      })

      animationService.actions.performAction({
        clip: idleClip,
        loopCount: Infinity,
        blendTime: 2000
      })
    }
    rest.hurry(greetClip.name)
    startupTimer = setTimeout(() => {
      // A host has a greeting of their own.
      if (staged && begin()) startupPlayedRef.current = true
      else welcome(60)
    }, 500)

    return () => clearTimeout(startupTimer)
  }, [animationsEnabled, animationService, actions, mixer, rest, emoteService, isAvatarVisible, greetClip, idleClip, staged])

  // 60 FPS Render & Animation Loop: Lip-sync + Autonomous Vitality + Animations
  // This cleanup must run before the mixer's subscriber (useExternalAnimations). The mixer
  // writes authored bone tracks during its own useFrame callback; removing last
  // frame's additive posture after that write subtracts from the authored pose
  // and makes gestures jump. A negative-priority subscriber gives the next
  // mixer tick a clean authored base, while the main subscriber below applies
  // this frame's procedural offsets after the mixer.
  useFrame(() => {
    const object = avatarRef.current
    if (!object || avatarOwners.get(object) !== avatarOwnerTokenRef.current) return

    removeBoneOffsets(previousBoneOffsetsRef.current)
    previousBoneOffsetsRef.current = []
    body.restore()
  }, -1)

  useFrame((threeState, delta) => {
    const object = avatarRef.current
    if (!object || avatarOwners.get(object) !== avatarOwnerTokenRef.current) return
    if (typeof document !== 'undefined' && document.hidden) return

    // Open the frame. Producers publish below; the compositor writes once, at
    // step 7. Note there is deliberately no `vrm.expressionManager.update()`
    // here any more — the VRM face rig flushes on commit, and flushing a
    // half-built frame here is what let a zeroed expression win the write.
    const compositor = compositorRef.current
    compositor.begin()

    // 1. Audio-Driven Lip Sync: the TTS voice, or a live talk reply (talkAnalyser is null otherwise)
    const liveTtsService = ttsServiceRef.current
    const analyser = liveTtsService?.actions.getAnalyser() ?? talkAnalyser()
    if (analyser) {
      if (!lipSyncRef.current || (lipSyncRef.current as unknown as { analyser: AnalyserNode }).analyser !== analyser) {
        lipSyncRef.current = new AudioLipSync(analyser)
      }
    } else if (lipSyncRef.current) {
      // The audio graph went away — playback finished, or a barge-in tore it down.
      // Keeping the old AudioLipSync alive means `update()` goes on returning its
      // last smoothed reading against a dead AnalyserNode, so `isSpeaking` stays
      // true and the jaw hangs open long after the sound stopped. Drop it.
      lipSyncRef.current = null
    }

    const audioState = lipSyncRef.current?.update(delta) ?? null

    // 2. Phoneme / Text Viseme Schedule
    const speechInfo = liveTtsService?.actions.getCurrentSpeechInfo()
    const currentText = speechInfo?.text ?? ''
    if (currentText !== lastTextRef.current) {
      lastTextRef.current = currentText
      if (currentText.length > 0) {
        phonemeEngineRef.current.setUtterance(currentText, speechInfo?.duration)
      } else {
        phonemeEngineRef.current.clear()
      }
    }

    let timedViseme: VisemeWeights | null = null
    if (speechInfo && currentText.length > 0 && speechInfo.startTime > 0) {
      const ctx = speechInfo.audioContext
      const currentTime = ctx ? ctx.currentTime : performance.now() / 1000
      const playbackTime = currentTime - speechInfo.startTime
      timedViseme = phonemeEngineRef.current.getActiveViseme(playbackTime)
    }

    // 3. Blend audio + text into mouth weights. NOTHING is written to the rig
    //    here: every producer below publishes to the compositor, which arbitrates
    //    once and performs the only write of the frame.
    const acousticWeights =
      audioState || timedViseme
        ? blendAudioAndText(
            audioState || { energy: 0, lowBand: 0, midBand: 0, highBand: 0, isSpeaking: false },
            timedViseme,
            prevWeightsRef.current,
            0.35,
            delta
          )
        : null
    if (acousticWeights) prevWeightsRef.current = acousticWeights

    // 4. Autonomous facial vitality (blinks, saccades, gaze, acoustic brows).
    //
    // "Is it speaking" is answered by the audio graph whenever there IS one.
    // The reported text is only a fallback for engines that expose no graph at
    // all (browser `speechSynthesis`), and even then it is bounded by the
    // utterance's own duration — the TTS service does not always clear the text
    // when a single utterance ends, and trusting it unbounded is what left the
    // mouth open indefinitely after the last word.
    const spokenElapsed =
      speechInfo && speechInfo.startTime > 0
        ? (speechInfo.audioContext ? speechInfo.audioContext.currentTime : performance.now() / 1000) -
          speechInfo.startTime
        : Number.POSITIVE_INFINITY
    const textSpeaking =
      !analyser &&
      Boolean(speechInfo?.text) &&
      spokenElapsed < (speechInfo?.duration ?? 0) + SPEECH_TAIL_SECONDS
    const isSpeaking = Boolean(audioState?.isSpeaking) || textSpeaking
    const talking = isSpeaking || conversationStatus === 'speaking'
    const manner = mannerOf(PersonalitySettingsState.get().selected)
    const face = emotesEnabled && emoteService ? emoteService.state.emote : undefined
    // On a stage the body turns the head, and the eyes go on from there once it has.
    const eyesAimed = Boolean(staged && face && eyesTurn(face))
    const dynamics = dynamicsEngineRef.current.update({
      elapsedTime: threeState.clock.getElapsedTime(),
      delta,
      // A headset has no cursor, only the last place one was before it was put on.
      ...(threeState.gl.xr?.isPresenting
        ? straightAhead
        : { pointerX: threeState.pointer.x, pointerY: threeState.pointer.y }),
      look: staged ? body.look(delta) : undefined,
      head: staged ? body.head : undefined,
      eyesAimed,
      audioState,
      // The real conversational state, not a two-value stand-in. This is what
      // makes the avatar lean in while listening, avert its gaze while thinking,
      // and blink faster under cognitive load — all of which the dynamics engine
      // already implemented and none of which could ever fire before.
      conversationState: isSpeaking ? 'speaking' : conversationStatus
    })

    // 5. Advance the services. These now only update their own internal state —
    //    the applyToRig / applyToVRM / applyToMorphTargets calls that used to
    //    follow are gone, because they are what made three engines fight over the
    //    same morph targets every frame.
    if (animationsEnabled && animationService) {
      animationService.actions.update(clipStep(delta))
    }
    if (visemesEnabled && visemeService) {
      visemeService.actions.update(delta)
    }
    if (emotesEnabled && emoteService) {
      emoteService.actions.update(delta, talking, !staged)
    }

    // 6. Publish contributions, lowest layer first.
    if (emotesEnabled && emoteService) {
      const unknown = publishLook(compositor, faceRigRef.current, emoteService.state.emote.targets)
      if (unknown.length > 0 && !warnedUnmappedRef.current) {
        warnedUnmappedRef.current = true
        console.warn('[avatar] emote targets with no canonical mapping:', unknown.join(', '))
      }
    }

    // Rebuild the coarticulated schedule when the engine reports new timings.
    // Browser boundary events land mid-utterance, so this grows word by word.
    const timings = liveTtsService?.actions.getSpeechTimings()
    const scheduleLoaded = scheduledSpeechRef.current.update(timings)

    const speech = selectSpeechSource({
      scheduled: {
        source: scheduledSpeechRef.current,
        playbackSeconds: Number.isFinite(spokenElapsed) ? spokenElapsed : 0,
        loaded: scheduleLoaded
      },
      visemeState: visemesEnabled ? visemeService?.state.viseme : undefined,
      acoustic: acousticWeights,
      isSpeaking
    })
    // June has both native visemes and ARKit targets. Keep other rigs and the
    // default URL on their existing path. The current utterance owns its track.
    const motion = source === JUNE ? timings?.motion : undefined
    const sample = motion && isSpeaking ? motion.sample(spokenElapsed) : null
    const hasMotion = sample && sample.blend > 0 && !scheduledSpeechRef.current.silentAt(spokenElapsed)
    if (motion && scheduleLoaded && isSpeaking && (speech.kind === 'scheduled' || hasMotion)) {
      const timed = speech.kind === 'scheduled' ? speech.contributions : {}
      speech.contributions = mixSpeech(
        motion.mode, timed, hasMotion ? sample.weights : null,
        audioState ? audioState.energy / .26 : 1, sample?.blend
      )
      speech.claimsMouth = Object.values(speech.contributions).some(weight => weight > 0)
      if (hasMotion) speech.kind = 'neural'
    }
    compositor.setAll(FACE_LAYERS.SPEECH, speech.contributions)
    if (speech.claimsMouth) {
      compositor.claim(FACE_LAYERS.SPEECH, MOUTH_REGIONS)
      // The end of the chain: the first frame on which the mouth actually moves.
      markLatency('first-viseme')
    }
    setFaceSpeechDebug({
      kind: speech.kind,
      hasAnalyser: Boolean(analyser),
      energy: audioState?.energy ?? 0,
      claimed: speech.claimsMouth,
      text: currentText,
      keys: Object.keys(speech.contributions).length,
      frame: ++frameCounterRef.current
    })

    if (dynamicsEnabled) {
      compositor.setAll(FACE_LAYERS.VITALITY, dynamics.blendshapes as Record<string, number>)
    }

    // Scripted capture beats every autonomous producer, by design.
    const override = getFaceOverride()
    if (override) compositor.setAll(FACE_LAYERS.OVERRIDE, override)

    // 7. One arbitration, one write.
    compositor.applyTo(faceRigRef.current, delta)

    // 8. Lay the body's own motion over the authored animation: the walk or the seat, gestures, hands that go with
    //    speech, and the turns of the head and the back worked out above.
    let turns = dynamics.boneRotations
    if (staged) {
      const playing = animationsEnabled && animationService?.actions.getCurrentInfo().currentClip
      // The voice says one sentence after another, and a live reply does not say when it will end.
      const more = (liveTtsService?.state.audioQueue ?? 0) > 1 ? 4 : 0
      turns = body.update(delta, {
        occasion: talking ? 'speaking' : conversationStatus === 'loading' ? 'idle' : conversationStatus,
        left: speechInfo?.text ? speechInfo.duration - spokenElapsed + more : isSpeaking ? 4 : 0,
        sad: emoteService?.state.emote.currentEmotion === 'sad',
        manner,
        busyHands: Boolean(playing && playing.category !== 'idle'),
        still: !animationsEnabled || Boolean(reducedMotion?.matches),
        turns
      })
    }
    previousBoneOffsetsRef.current = addBoneOffsets(object, bonesRef.current, turns)
    turnTwistJoints(twistJointsRef.current)
    if (eyesAimed && face) aimEyes(face, body.seen())

    if (avatarScene && !bonesRef.current.Head && !bonesRef.current.Spine2) {
      const baseRotation = sceneBaseRotationRef.current
      if (baseRotation) {
        avatarScene.rotation.x = baseRotation.x + dynamics.sceneOffset.rotationX
        avatarScene.rotation.y = baseRotation.y + dynamics.sceneOffset.rotationY
        avatarScene.rotation.z = baseRotation.z + dynamics.sceneOffset.rotationZ
      }
      if (sceneBasePositionYRef.current !== null) {
        avatarScene.position.y = sceneBasePositionYRef.current + dynamics.sceneOffset.positionY
      }
    }

    // 9. VRM secondary motion: look-at, node constraints, spring bones and material
    //    updates. Not vrm.update(), which would also re-drive the humanoid and the
    //    expression manager that the mixer and face compositor already drive.
    if (isVRM && vrm) {
      updateVrmFrameMotion(vrm, delta)
    } else {
      // Non-VRM rigs get the same courtesy from our own solver. Last write of the
      // frame, after the mixer and after the dynamics engine's scene offsets, so
      // the chains hang off wherever the body actually ended up.
      for (const chain of springChainsRef.current) chain.update(delta)
    }
  })

  const handleAvatarClick = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation()
      if (wasDrag(event)) return
      if (staged && greet()) return
      const clip = getClipForTap(avatarCatalog)
      if (animationService && emoteService && clip) {
        emoteService.actions.performAction({
          emotion: 'happy',
          relaxTime: Math.max(0, clip.duration - 1000)
        })

        animationService.actions.performAction({
          clip,
          immediate: true,
          loopCount: 1,
          blendTime: 1000
        })

        animationService.actions.performAction({
          clip: idleClip,
          loopCount: Infinity,
          blendTime: 1000
        })
      }
    },
    [animationService, emoteService, avatarCatalog, idleClip, staged]
  )

  const avatar = (
    <primitive
      ref={avatarRef}
      object={avatarScene as THREE.Object3D}
      onClick={handleAvatarClick}
      visible={isAvatarVisible}
    />
  )
  if (bodySource && avatarScene) {
    return (
      <>
        {avatar}
        <NeuralBody scene={avatarScene} source={source} female={isFeminineAvatar(bodySource)} ttsService={ttsService} />
      </>
    )
  }
  // A VRM is drawn a step to its side once its head has been found. On a stage it stands on its mark.
  if (!staged || !isVRM) return avatar
  return (
    <group position-x={-VRM0_HEAD_OFFSET_X} visible={isAvatarVisible}>
      {avatar}
    </group>
  )
}

// Memoize so unrelated parent re-renders don't churn the (expensive) avatar.
const AvatarModelMemo = memo(AvatarModelComponent)

// Remount the whole avatar when the selected model changes: a new mesh means new
// morph targets, a new skeleton family (GLB vs VRM), and a fresh startup greet, so
// keying by selectedModel re-initializes every ref/effect cleanly instead of trying
// to mutate a live rig in place.
//
// A drawn avatar (an `orb:` source) has no model to load: it gets the orb, which
// reads the same voice and conversation status and frames itself the same way.
//
// It waits for its files by itself, so that the room and its light are there while an avatar is loading. A drawn avatar's
// code, and the Hologram's points, are loaded as well, so both kinds can fail.
export const AvatarModel = (props: AvatarModelProps) => {
  const selectedModel = useSelectedModel()
  const nobody = useNobodyHere()
  // Here and not in the avatar itself, so that a model is also let go if it is left again while it loads
  const bodySource = neuralBodyFor(selectedModel)
  const model = bodySource ?? selectedModel
  useEffect(() => holdModel(model, () => useLoader.clear(GLTFLoader, model)), [model])
  // Choosing one again tries again.
  if (nobody) return null
  const avatar = <AvatarModelMemo {...props} />
  return (
    <AvatarBoundary key={selectedModel} source={selectedModel} onFail={showDefaultAvatar}>
      {isOrbAvatarSource(selectedModel) && !bodySource ? (
        <OrbAvatar
          source={selectedModel}
          ttsService={props.ttsService}
          onHeadLocated={props.onHeadLocated}
          cameraDistance={props.cameraDistance}
          cameraTargetDrop={props.cameraTargetDrop}
          spatialAudio={props.spatialAudio}
          detail={props.drawnDetail}
          inRoom={props.inRoom}
        />
      ) : (
        // A stage waits for whoever comes next, and notices by being hidden itself
        (props.staged && avatar) || <Suspense fallback={null}>{avatar}</Suspense>
      )}
    </AvatarBoundary>
  )
}

/** Goes back to the default model after one failed, and forgets the failure so it can be tried again. */
function showDefaultAvatar(source: string) {
  forgetFailedClips()
  const body = neuralBodyFor(source)
  if (body) {
    useLoader.clear(GLTFLoader, body)
    const files = headFiles.get(source)
    if (files) useLoader.clear(THREE.FileLoader, files)
  } else if (isOrbAvatarSource(source)) useLoader.clear(THREE.FileLoader, HOLOGRAM_URL)
  else useLoader.clear(GLTFLoader, source)
  AvatarState.set((prev) => ({ ...prev, selectedModel: AVATAR_MODEL, failedModel: source }))
}

// The chosen avatar and the clip it stands with start to load with the app, not once the scene is ready for them. That needs
// no look at the renderer: the canvas draws with WebGL unless the address asks for the other (see `rendererIsNodeBased`).
const { selectedModel: firstModel } = AvatarState.get()
if (!isOrbAvatarSource(firstModel) && !requestsWebGPU()) {
  useLoader.preload(GLTFLoader, firstModel, setUpLoader)
  void loadClipFile(getIdleClip(catalogOf(firstModel)).path)
}
