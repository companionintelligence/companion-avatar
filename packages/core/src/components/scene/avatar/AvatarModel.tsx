import { useSimpleStore } from '@hexafield/simple-store/react'
import { VRM, VRMCore, VRMLoaderPlugin, VRMUtils, MToonMaterialLoaderPlugin } from '@pixiv/three-vrm'
import { MToonNodeMaterial } from '@pixiv/three-vrm/nodes'
import { createVRMAnimationClip, VRMAnimation, VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation'
import { useAnimations } from '@react-three/drei'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/Addons.js'
import type { GLTFParser } from 'three/examples/jsm/Addons.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'


import { mixSpeech } from '../../../services/face/neuralSpeech'
import { AvatarOptions, isRocketboxAvatar } from './AvatarOptions'
import { AvatarState } from './avatarState'
import { AvatarBoundary } from './AvatarBoundary'
import { VRM0_HEAD_OFFSET_X, locateAvatarHead } from './headLocate'
import { OrbAvatar } from './orb/OrbAvatar'
import { isOrbAvatarSource } from './orb/orbCatalog'
import { setAvatarShadows } from './avatarShadows'
import { lightByAngle } from './drawnLight'
import { addBoneOffsets, removeBoneOffsets, type AddedOffsets } from './boneOffsets'
import { updateVrmFrameMotion } from './vrmFrameMotion'
import { bindTracksToRawBones, captureBoneRests } from './vrmaRetarget'
import { bipedBodyTracks } from './animationTrackBinding'
import { useAvatarBody } from './avatarBody'
import { bindClip, isFeminine } from './motionLibrary'
import { wasDrag } from '../stage/onlooker'
import { ConversationStatusState } from '../../../services/conversation/conversationStatus'
import {
  VRMA_CLIPS,
  GLB_CLIPS,
  getAvatarCatalog,
  getIdleClip,
  getGreetClip,
  getRandomClip,
  updateAnimationDurations
} from '../../../services/animation/config/animationClips'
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
import { translateEmoteTargets } from '../../../services/face/emoteVocabulary'
import { ScheduledSpeechSource, selectSpeechSource } from '../../../services/face/speechSource'
import { mark as markLatency } from '../../../services/telemetry/latency'
import { setVoicePosition } from '../../../services/tts/audioGraph'
import { direct } from '../../../services/stage'
import type { Move } from '@ci-avatar/engine/walk'

// Default to a fully-rigged RPM pro model (visemes + ARKit morphs) so the default
// companion lip-syncs and shows facial emotion. 'Liam' (LiamCES2) is a bare mesh with
// no morph targets — body-animation only — so it's no longer the default.
const AVATAR_MODEL = AvatarOptions.Greg
const avatarOwners = new WeakMap<THREE.Object3D, symbol>()

/**
 * Grace period after an utterance's nominal end during which a text-driven
 * (graph-less) speech source still counts as speaking. Covers the slack between
 * an estimated duration and the real one without letting a stale text flag hold
 * the mouth open forever.
 */
const SPEECH_TAIL_SECONDS = 0.25

/**
 * Keep a loaded URL array stable when its members are stable.
 *
 * `useLoader` returns a new outer array when a URL list is resolved. Passing that
 * fresh array to drei's `useAnimations` makes drei tear down every action and
 * recreate the mixer whenever an unrelated avatar state field changes.
 */
const useStableArray = <T,>(items: T[]): T[] => {
  const stableRef = useRef(items)
  if (
    stableRef.current.length !== items.length ||
    items.some((item, index) => stableRef.current[index] !== item)
  ) {
    stableRef.current = items
  }
  return stableRef.current
}


interface AvatarModelProps {
  visemeService?: ReturnType<typeof useVisemeService>
  emoteService?: ReturnType<typeof useEmoteService>
  animationService?: ReturnType<typeof useAnimationService>
  ttsService?: ReturnType<typeof useTTSService>
  onHeadLocated?: (target: [number, number, number], position: [number, number, number]) => void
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
}

/** What a tap on the avatar gets, one after another. */
const greetings: readonly Move[] = ['wave', 'nod', 'cheer', 'shrug']
const straightAhead = { pointerX: 0, pointerY: 0 }

// Custom hook to load external animation files, including VRMA animations.
// Exported alongside AvatarModel because it is the loader for exactly that component;
// the app harness also imports it directly.
// eslint-disable-next-line react-refresh/only-export-components
export const useExternalAnimations = (
  avatarRef: React.RefObject<THREE.Object3D | null>,
  vrm?: VRMCore,
  catalog: Record<string, AnimationClip> = vrm ? VRMA_CLIPS : GLB_CLIPS,
  avatarRoot?: THREE.Object3D | null
) => {
  // A single loader hook accepts a changing URL list without changing hook order.
  // Request only the active rig's catalog; the other rig's clips cannot bind here.
  const catalogClips = useMemo(() => Object.values(catalog), [catalog])
  // One request per file: the Rocketbox entries of a set share their file.
  const clipPaths = useMemo(() => [...new Set(catalogClips.map((clip) => clip.path))], [catalogClips])
  const isVrmCatalog = Boolean(vrm)
  const extendLoader = useCallback(
    (loader: GLTFLoader) => {
      if (isVrmCatalog) loader.register((parser: GLTFParser) => new VRMAnimationLoaderPlugin(parser))
      loader.setMeshoptDecoder(MeshoptDecoder)
    },
    [isVrmCatalog]
  )
  const loadedGLTFs = useLoader(GLTFLoader, clipPaths, extendLoader)
  const stableGLTFs = useStableArray(loadedGLTFs)
  const animationRoot = avatarRoot ?? avatarRef.current

  // Collect all animations
  const allAnimations = useMemo(() => {
    const animations: THREE.AnimationClip[] = []
    const gltfFor = (entry: AnimationClip) => stableGLTFs[clipPaths.indexOf(entry.path)]

    if (vrm) {
      // The rests each clip is carried over onto the real bones, read once per model (see vrmaRetarget.ts)
      const boneRests = captureBoneRests(vrm)

      // Process VRMA
      catalogClips.forEach((entry) => {
        const gltf = gltfFor(entry)
        if (!gltf) return
        const vrmAnimation: VRMAnimation | undefined = (gltf as { userData?: { vrmAnimations?: VRMAnimation[] } })
          .userData?.vrmAnimations?.[0]

        if (vrmAnimation && vrm) {
          const clip = createVRMAnimationClip(vrmAnimation, vrm)
          clip.name = entry.name
          // The clip is made for the normalized skeleton and the mixer drives the real bones: bind
          // the tracks to their names and carry each rotation over its bone's rest. Neck and head
          // tracks are dropped; the gaze service owns those.
          clip.tracks = bindTracksToRawBones(clip.tracks, boneRests).filter((track) => {
            const lower = track.name.toLowerCase()
            return !(lower.includes('neck') || lower.includes('head'))
          })

          animations.push(clip)
        }
      })
    } else {
      // Process GLTF/GLB
      catalogClips.forEach((entry) => {
        const gltf = gltfFor(entry)
        if (!gltf) return
        const sources = entry.fileAnimation
          ? gltf.animations.filter((animation) => animation.name === entry.fileAnimation)
          : gltf.animations
        sources.forEach((animation) => {
          const name = entry.name
          const clip = animationRoot
            ? bindClip(animation, gltf.scene, animationRoot, name)
            : animation.clone()
          clip.name = name
          if (entry.fileAnimation) clip.tracks = bipedBodyTracks(clip.tracks)
          animations.push(clip)
        })
      })
    }

    // Update animation clip durations from the actual loaded animations
    updateAnimationDurations(animations)

    return animations
  }, [stableGLTFs, vrm, catalogClips, clipPaths, animationRoot])

  // Hook into R3F's animation system

  const { actions, mixer } = useAnimations(allAnimations, avatarRef)
  return { actions, mixer, animations: allAnimations }
}

const AvatarModelComponent = ({
  visemeService,
  emoteService,
  animationService,
  ttsService,
  onHeadLocated,
  cameraDistance = 0.5,
  cameraTargetDrop = 0,
  spatialAudio = false,
  selfShadows = true,
  staged = false
}: AvatarModelProps) => {
  const { camera: viewerCamera, gl: renderer } = useThree()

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
  const sceneBaseRotationRef = useRef<THREE.Euler | null>(null)
  const sceneBasePositionYRef = useRef<number | null>(null)
  const startupPlayedRef = useRef<boolean>(false)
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

  const { selectedModel, visemesEnabled, emotesEnabled, animationsEnabled, dynamicsEnabled } = state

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

  const gltf = useLoader(GLTFLoader, selectedModel, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder)
    loader.register((parser: GLTFParser) => {
      if (!rendererIsNodeBased) return new VRMLoaderPlugin(parser)
      const mtoonMaterialPlugin = new MToonMaterialLoaderPlugin(parser, {
        materialType: MToonNodeMaterial
      })
      return new VRMLoaderPlugin(parser, { mtoonMaterialPlugin })
    })
  })

  const isVRM = selectedModel.toLowerCase().endsWith('.vrm')
  const vrm = isVRM ? (gltf.userData.vrm as VRM) : undefined

  const feminine = isFeminine(selectedModel)
  const avatarCatalog = getAvatarCatalog(isVRM, feminine, isRocketboxAvatar(selectedModel))
  const idleClip = getIdleClip(avatarCatalog)
  const greetClip = getGreetClip(avatarCatalog)
  const avatarScene = isVRM ? vrm?.scene : gltf.scene
  const avatarRef = useRef<THREE.Object3D>(null)
  const body = useAvatarBody({
    scene: avatarScene,
    vrm,
    feminine,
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

  // An avatar holds tens of megabytes on the graphics chip. When another has taken its place, it lets go of them.
  useEffect(
    () => () => {
      if (AvatarState.get().selectedModel === selectedModel) return
      useLoader.clear(GLTFLoader, selectedModel)
      VRMUtils.deepDispose(gltf.scene)
    },
    [gltf, selectedModel]
  )

  // Before the first picture, so that no shader is made twice.
  useLayoutEffect(() => lightByAngle(vrm?.materials), [vrm])

  // Normalize a VRM once, independently of the landscape/portrait camera marks.
  useEffect(() => {
    if (isVRM && vrm?.humanoid) VRMUtils.rotateVRM0(vrm)
  }, [isVRM, vrm])

  // Reframe on a change of aspect class as well as a new avatar.
  useEffect(() => {
    if (!avatarRef.current || !viewerCamera) return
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
        cameraTargetDrop
      })

      onHeadLocated?.(cameraTarget, cameraPosition)
      // Place the voice at the head. In XR a voice from the middle of your own
      // skull breaks presence more completely than any visual flaw; on a flat
      // desktop bust it is off, because there is no room for it to be in.
      if (spatialAudio) setVoicePosition(headWorldPosition.toArray() as [number, number, number])
      else setVoicePosition(null)
    }
  }, [avatarScene, body, cameraDistance, cameraTargetDrop, isVRM, onHeadLocated, spatialAudio, staged, viewerCamera, vrm])

  // Load external animations from animationClips.ts
  const { actions, mixer } = useExternalAnimations(avatarRef, vrm, avatarCatalog, avatarScene)

  // Setup animation service with R3F
  useEffect(() => {
    if (!avatarScene || !animationService || !actions || !mixer || !animationsEnabled) return

    const validActions: Record<string, THREE.AnimationAction> = {}
    Object.entries(actions).forEach(([name, action]) => {
      if (action) {
        validActions[name] = action
      }
    })

    // On a stage the hands go with what is being said, so a reply finds no clip to play by chance.
    const catalog = staged ? { [idleClip.name]: idleClip } : avatarCatalog
    animationService.actions.setup(validActions, mixer, avatarRef.current || undefined, idleClip, catalog)

    let raf = 0
    const startedAt = performance.now()
    const REVEAL_TIMEOUT_MS = 6000

    const revealWhenAnimating = () => {
      const driving = Object.values(validActions).some((a) => a.isRunning() && a.time > 0)
      if (driving || performance.now() - startedAt > REVEAL_TIMEOUT_MS) {
        setIsAvatarVisible(true)
        return
      }
      raf = requestAnimationFrame(revealWhenAnimating)
    }
    raf = requestAnimationFrame(revealWhenAnimating)

    return () => cancelAnimationFrame(raf)
  }, [animationsEnabled, animationService, actions, mixer])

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

    // Secondary motion for non-VRM rigs that carry dangling bones.
    //
    // Inert on the shipped roster and known to be: the GLB avatars have 67 bones
    // and zero hair/cloth joints (their hair is a static mesh), and every rig that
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
      if (emotesEnabled && emoteService && morphTargets.length > 0) {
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
      // glTF scene is mounted again — drei caches by URL — and the new avatar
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

    const startupTimer = setTimeout(() => {
      if (staged && direct({ do: 'perform', move: 'wave' })) {
        startupPlayedRef.current = true
        return
      }
      emoteService.actions.performAction({ emotion: 'happy', relaxTime: greetClip.duration })

      animationService.actions.performAction({
        clip: greetClip,
        immediate: true,
        loopCount: 1,
        blendTime: 300
      })

      animationService.actions.performAction({
        clip: idleClip,
        loopCount: Infinity,
        blendTime: 2000
      })
      startupPlayedRef.current = true
    }, 500)

    return () => clearTimeout(startupTimer)
  }, [animationsEnabled, animationService, actions, mixer, emoteService, isAvatarVisible, greetClip, idleClip, isVRM, staged])

  // 60 FPS Render & Animation Loop: Lip-sync + Autonomous Vitality + Animations
  // This cleanup must run before drei's internal mixer subscriber. The mixer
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

    const audioState = lipSyncRef.current?.update() ?? null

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
            0.35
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
    const manner = mannerOf(PersonalitySettingsState.get().selected)
    const dynamics = dynamicsEngineRef.current.update({
      elapsedTime: threeState.clock.getElapsedTime(),
      delta,
      // A headset has no cursor, only the last place one was before it was put on.
      ...(threeState.gl.xr?.isPresenting
        ? straightAhead
        : { pointerX: threeState.pointer.x, pointerY: threeState.pointer.y }),
      look: staged ? body.look() : undefined,
      head: staged ? body.head : undefined,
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
      animationService.actions.update(delta)
    }
    if (visemesEnabled && visemeService) {
      visemeService.actions.update(delta)
    }
    if (emotesEnabled && emoteService) {
      emoteService.actions.update(delta)
    }

    // 6. Publish contributions, lowest layer first.
    if (emotesEnabled && emoteService) {
      const { weights, unmapped } = translateEmoteTargets(
        emoteService.state.emote.targets as unknown as Record<string, unknown>
      )
      compositor.setAll(FACE_LAYERS.EMOTION, weights)
      if (unmapped.length > 0 && !warnedUnmappedRef.current) {
        warnedUnmappedRef.current = true
        console.warn('[avatar] emote targets with no canonical mapping:', unmapped.join(', '))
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
    const motion = selectedModel.endsWith('/Female_Adult_07.mid.glb') ? timings?.motion : undefined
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
    const talking = isSpeaking || conversationStatus === 'speaking'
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

  const taps = useRef(0)
  const handleAvatarClick = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation()
      if (wasDrag(event)) return
      if (staged && direct({ do: 'perform', move: greetings[taps.current++ % greetings.length] })) return
      if (animationService && emoteService) {
        // The Rocketbox set has no clip of this kind, and greets instead.
        const randomAction = getRandomClip('action', avatarCatalog) ?? greetClip
        emoteService.actions.performAction({
          emotion: 'happy',
          relaxTime: Math.max(0, randomAction.duration - 1000)
        })

        animationService.actions.performAction({
          clip: randomAction,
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
    [animationService, emoteService, avatarCatalog, greetClip, idleClip, staged]
  )

  const avatar = (
    <primitive
      ref={avatarRef}
      object={avatarScene as THREE.Object3D}
      onClick={handleAvatarClick}
      visible={isAvatarVisible}
    />
  )
  // A VRM is drawn a step to its side once its head has been found. On a stage it stands on its mark.
  return staged && isVRM ? <group position-x={-VRM0_HEAD_OFFSET_X}>{avatar}</group> : avatar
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
export const AvatarModel = (props: AvatarModelProps) => {
  const [state] = useSimpleStore(AvatarState)
  if (isOrbAvatarSource(state.selectedModel)) {
    return (
      <OrbAvatar
        key={state.selectedModel}
        source={state.selectedModel}
        ttsService={props.ttsService}
        onHeadLocated={props.onHeadLocated}
        cameraDistance={props.cameraDistance}
        cameraTargetDrop={props.cameraTargetDrop}
        spatialAudio={props.spatialAudio}
      />
    )
  }
  return (
    <AvatarBoundary key={state.selectedModel} source={state.selectedModel} onFail={showDefaultAvatar}>
      <AvatarModelMemo {...props} />
    </AvatarBoundary>
  )
}

/** Goes back to the default model after one failed, and forgets the failure so it can be tried again. */
function showDefaultAvatar(source: string) {
  if (source === AVATAR_MODEL) return
  useLoader.clear(GLTFLoader, source)
  AvatarState.set((prev) => ({ ...prev, selectedModel: AVATAR_MODEL, failedModel: source }))
}

