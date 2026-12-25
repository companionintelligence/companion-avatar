/**
 * AvatarHarness — a deterministic capture surface for visual tests.
 *
 * Renders ONLY the avatar (no chat/control UI) and exposes `window.__harness` so a
 * Playwright driver can select any avatar, play any body animation, fire any facial
 * emote, and drive lip-sync — then capture frames that are encoded to animated WebP
 * (see e2e/capture/). It reuses the real viseme/emote/animation services and the real
 * AvatarModel, so what it captures is exactly what ships.
 *
 * Served as a separate Vite entry at /harness.html. Query params:
 *   ?avatar=Greg   initial avatar (AvatarOptions or ORB_AVATAR_OPTIONS key)
 *   ?shot=body|upper|face   camera framing (default body)
 *   ?bg=transparent|dark    background (default dark)
 *   ?tts=synthetic|browser  speech engine (default synthetic)
 *   ?ttsVolume=0..1         speech level (default 0, silent) — see ./speechMode
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  AvatarModel,
  AvatarState,
  AvatarOptions,
  DatacenterDiorama,
  MachineRoomLight,
  ORB_AVATAR_OPTIONS,
  getAvatarCatalog,
  getIdleClip,
  getRandomClip,
  useAnimationService,
  useEmoteService,
  useTTSService,
  useVisemeService,
  type AnimationClip,
  type EmotionType,
  getAudioGraph,
  getFaceCompositorTrace,
  getFaceOverride,
  getFaceSpeechDebug,
  getOrbSnapshot,
  isFeminineAvatar,
  isRocketboxAvatar,
  setConversationStatus,
  setFaceOverride,
  StudioEnvironment
} from '@ci-avatar/core'
import { canonicalMorphName } from '@ci-avatar/engine'
import { needsSilencedOutput, speechModeFromParams } from './speechMode'
import { findAStarWalkPath, type WalkPoint } from './astarWalk'

type Shot = 'face' | 'upper' | 'body'
type TTSService = ReturnType<typeof useTTSService>

declare global {
  interface Window {
    /**
     * Debug/QA surface driven by the Playwright capture driver (see e2e/capture/).
     * Typed loosely on purpose: it is consumed from `page.evaluate` as plain JS, and
     * pinning an interface here would just duplicate the literal below.
     */
    __harness?: Record<string, unknown>
    __harnessReady?: boolean
    __avatarLoaded?: boolean
    __avatarWalkReady?: boolean
  }
}

const params = new URLSearchParams(location.search)
const initialAvatar = params.get('avatar')
const transparent = params.get('bg') === 'transparent'
const astarWalkDemo = params.get('walk') === 'astar'
/** How far in front of the desk the walk crosses the machine room. The front wall is at 3.3 m. */
const WALK_Z = 1.25
const WALK_START: WalkPoint = { x: -2.6, z: WALK_Z }
const WALK_GOAL: WalkPoint = { x: 2.6, z: WALK_Z }
const ASTAR_GRID = {
  minX: -3.2,
  maxX: 3.2,
  minZ: WALK_Z - 1,
  maxZ: WALK_Z + 1.5,
  cellSize: 0.25,
  // The cart is modelled as a circle whose radius includes a walking clearance margin.
  obstacles: [{ x: 0, z: WALK_Z, radius: 0.75 }]
} as const
const ASTAR_WALK_PATH = findAStarWalkPath(WALK_START, WALK_GOAL, ASTAR_GRID)

/** The source for a harness avatar name: a model from AvatarOptions, or a drawn orb. */
const avatarSource = (name: string): string | undefined =>
  AvatarOptions[name as keyof typeof AvatarOptions] ?? ORB_AVATAR_OPTIONS[name]

// Chosen before the first render: the app's own avatar may be loaded by then, and would be drawn and reported as
// loaded in place of the one the page asks for.
const initialSource = initialAvatar ? avatarSource(initialAvatar) : undefined
if (initialSource) AvatarState.set((s) => ({ ...s, selectedModel: initialSource }))

// Fixed for the life of the page. An unknown engine or level throws here, on purpose.
const speechMode = speechModeFromParams(params)
const silencedOutput = needsSilencedOutput(speechMode)

const SHOTS: Record<Shot, { d: number; ty: number; cy: number; fov: number }> = {
  face: { d: 1.15, ty: -0.02, cy: 0.05, fov: 26 },
  // Keep the head, shoulders, and most expressive hand motion in frame during
  // authored talking/waving clips instead of letting the close crop hide it.
  upper: { d: 2.2, ty: -0.2, cy: 0.05, fov: 30 },
  // Body: camera pulled back with breathing room and held near-level with the look
  // target (mid-torso) — a high camera looking down foreshortens the neck and makes
  // shoulders read as hunched/raised.
  body: astarWalkDemo
    ? { d: 3.5, ty: -0.45, cy: 0.05, fov: 46 }
    : { d: 4.5, ty: -0.85, cy: 0.02, fov: 30 }
}

// Optional per-run tuning of the active shot: ?d=4.2&ty=-0.8&cy=0&fov=30
for (const k of ['d', 'ty', 'cy', 'fov'] as const) {
  const v = params.get(k)
  if (v !== null && !Number.isNaN(Number(v))) {
    SHOTS[(params.get('shot') as Shot) || 'body'][k] = Number(v)
  }
}

/** Shared frame state written by onHeadLocated / setShot, read by the camera rig. */
interface FrameState {
  head: THREE.Vector3
  forward: THREE.Vector3
  shot: Shot
  ready: boolean
}

function isVRMSelected() {
  return AvatarState.get().selectedModel.toLowerCase().endsWith('.vrm')
}

/** Catalog for the active avatar — feminine-aware and Rocketbox-aware, mirroring AvatarModel. */
function activeCatalog() {
  const model = AvatarState.get().selectedModel
  return getAvatarCatalog(isVRMSelected(), isFeminineAvatar(model), isRocketboxAvatar(model))
}

const morphIndexCache = new WeakMap<THREE.Mesh, Record<string, number>>()

/** A mesh's morph indices by canonical name, so the Rocketbox AK_ and AA_VI_ morphs read as ARKit and viseme names. */
function morphIndices(mesh: THREE.Mesh): Record<string, number> {
  let indices = morphIndexCache.get(mesh)
  if (!indices) {
    indices = Object.fromEntries(
      Object.entries(mesh.morphTargetDictionary ?? {}).map(([name, index]) => [canonicalMorphName(name), index])
    )
    morphIndexCache.set(mesh, indices)
  }
  return indices
}

/** Translate a model root so its rig anchor lands at a world-space point. */
function placeRigAnchor(root: THREE.Object3D, anchor: THREE.Object3D, target: THREE.Vector3) {
  root.updateWorldMatrix(true, true)
  const current = anchor.getWorldPosition(new THREE.Vector3())
  if (root.parent) {
    root.parent.updateWorldMatrix(true, false)
    const currentLocal = root.parent.worldToLocal(current.clone())
    const targetLocal = root.parent.worldToLocal(target.clone())
    root.position.add(targetLocal.sub(currentLocal))
  } else {
    root.position.add(target.sub(current))
  }
  root.updateWorldMatrix(true, true)
}

function findRigRoot(scene: THREE.Scene): THREE.Object3D | null {
  for (const child of scene.children) {
    let containsBone = false
    child.traverse((object) => {
      if ((object as THREE.Bone).isBone) containsBone = true
    })
    if (containsBone) return child
  }
  return null
}

function findHeadBone(root: THREE.Object3D): THREE.Object3D | null {
  const candidates: THREE.Object3D[] = []
  root.traverse((object) => {
    const normalized = object.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (candidates.length === 0 && (object as THREE.Bone).isBone && (normalized === 'head' || normalized.endsWith('head'))) {
      candidates.push(object)
    }
  })
  return candidates[0] ?? null
}

function CameraRig({ frameRef }: { frameRef: React.MutableRefObject<FrameState> }) {
  const { camera } = useThree()
  useFrame(() => {
    if (astarWalkDemo) {
      // A walk-through needs an environment camera. Following the avatar head made
      // the model leave frame as soon as the route root moved away from the origin.
      const perspective = camera as THREE.PerspectiveCamera
      perspective.position.set(0, 3.1, 9)
      perspective.lookAt(0, 1.05, 1.3)
      if (perspective.fov !== 48) {
        perspective.fov = 48
        perspective.updateProjectionMatrix()
      }
      return
    }
    const f = frameRef.current
    if (!f.ready) return
    const cfg = SHOTS[f.shot]
    const forwardH = f.forward.clone()
    forwardH.y = 0
    if (forwardH.lengthSq() < 1e-6) forwardH.set(0, 0, 1)
    forwardH.normalize()

    const lookTarget = f.head.clone()
    lookTarget.y += cfg.ty
    const camPos = lookTarget.clone().add(forwardH.multiplyScalar(cfg.d))
    camPos.y += cfg.cy

    camera.position.copy(camPos)
    camera.lookAt(lookTarget)
    if ((camera as THREE.PerspectiveCamera).fov !== cfg.fov) {
      ;(camera as THREE.PerspectiveCamera).fov = cfg.fov
      camera.updateProjectionMatrix()
    }
  })
  return null
}

function HarnessScene() {
  const visemes = useVisemeService()
  const emotes = useEmoteService()
  const animations = useAnimationService()
  // The harness deliberately uses a silent synthetic TTS backend. It exercises
  // the production decoded-audio -> analyser -> AudioLipSync -> AvatarModel path
  // without depending on a network TTS server or browser SpeechSynthesis.
  // `?tts=browser` swaps the deterministic synthetic PCM for the real
  // `speechSynthesis` engine, so the Tier C boundary-event path can be exercised
  // against an engine that actually has voices. Default stays synthetic: it is
  // reproducible and works in headless CI, which has no voices at all.
  // Silent also means the analyser reads nothing, so the speech layer reports no
  // source; `?ttsVolume=1` is what gives a test a mouth to watch (see ./speechMode).
  const tts = useTTSService({ config: { mode: speechMode.engine, volume: speechMode.volume } })
  const ttsRef = useRef(tts)
  ttsRef.current = tts
  // Keep the prop identity stable while forwarding every read and command to
  // the current hook instance. AvatarModel runs from R3F's frame loop, so it
  // should not depend on a React state object changing identity mid-utterance.
  const ttsDriver = useMemo<TTSService>(
    () => ({
      get state() {
        return ttsRef.current.state
      },
      actions: {
        speak: (text) => ttsRef.current.actions.speak(text),
        stopSpeaking: () => ttsRef.current.actions.stopSpeaking(),
        playAudioBuffer: (audioBuffer, speechText) => ttsRef.current.actions.playAudioBuffer(audioBuffer, speechText),
        getQueueStatus: () => ttsRef.current.actions.getQueueStatus(),
        getAnalyser: () => ttsRef.current.actions.getAnalyser(),
        getCurrentSpeechInfo: () => ttsRef.current.actions.getCurrentSpeechInfo(),
        getSpeechTimings: () => ttsRef.current.actions.getSpeechTimings()
      }
    }),
    []
  )
  const three = useThree()
  const walkRouteRef = useRef<{
    root: THREE.Object3D
    anchor: THREE.Object3D
    anchorY: number
    points: WalkPoint[]
    index: number
    speed: number
    startInfo: Record<string, unknown>
    procedural: boolean
    gaitBones: Array<{ bone: THREE.Bone; base: THREE.Euler; amplitude: number; direction: number }>
    elapsed: number
    restoreFlags: Pick<ReturnType<typeof AvatarState.get>, 'animationsEnabled' | 'dynamicsEnabled' | 'visemesEnabled' | 'emotesEnabled'>
  } | null>(null)
  const walkPreparationRef = useRef<{
    root: THREE.Object3D
    anchor: THREE.Object3D
    procedural: boolean
    walking: ReturnType<typeof activeCatalog>['walking']
    gaitBones: Array<{ bone: THREE.Bone; base: THREE.Euler; amplitude: number; direction: number }>
    restoreFlags: Pick<ReturnType<typeof AvatarState.get>, 'animationsEnabled' | 'dynamicsEnabled' | 'visemesEnabled' | 'emotesEnabled'>
    startInfo: Record<string, unknown>
  } | null>(null)

  useEffect(() => {
    if (!silencedOutput) return
    // The analyser is the one node wired to the speakers (see audioGraph). Cut that wire
    // and the voice still reaches the analyser at full level — an analyser with a
    // connected input and no output is pulled by the audio thread all the same — so
    // lip-sync reads a real signal and nothing is audible, headed or headless.
    getAudioGraph()?.analyser?.disconnect()
  }, [])

  const frameRef = useRef<FrameState>({
    head: new THREE.Vector3(0, 1.5, 0),
    forward: new THREE.Vector3(0, 0, 1),
    shot: (params.get('shot') as Shot) || 'body',
    ready: false
  })

  useEffect(() => {
    const w = window
    const prepareAStarWalk = () => {
      if (!astarWalkDemo) return null
      const avatarRoot = findRigRoot(three.scene)
      const walking = activeCatalog().walking
      const procedural = !walking
      if (!avatarRoot || (procedural && !isVRMSelected())) return null
      const head = findHeadBone(avatarRoot)
      if (!head) return null

      const previousPreparation = walkPreparationRef.current
      const restoreFlags = previousPreparation?.restoreFlags ?? {
        animationsEnabled: AvatarState.get().animationsEnabled,
        dynamicsEnabled: AvatarState.get().dynamicsEnabled,
        visemesEnabled: AvatarState.get().visemesEnabled,
        emotesEnabled: AvatarState.get().emotesEnabled
      }
      avatarRoot.traverse((object) => {
        const mesh = object as THREE.SkinnedMesh
        if (!mesh.isSkinnedMesh) return
        mesh.frustumCulled = false
        // Restore the asset bind pose before capturing its gait baseline. The
        // default idle/greeting action may otherwise leave an A-pose half-applied.
        mesh.skeleton.pose()
      })

      if (procedural) {
        Object.values(animations.state.actions ?? {}).forEach((action) => action.stop())
        animations.actions.setEnabled(false)
        AvatarState.set((state) => ({
          ...state,
          animationsEnabled: false,
          dynamicsEnabled: false,
          visemesEnabled: false,
          emotesEnabled: false
        }))
      }

      const points = ASTAR_WALK_PATH
      const firstDirection = points[1] ?? points[0]
      avatarRoot.rotation.y = Math.atan2(firstDirection.x - points[0].x, firstDirection.z - points[0].z)
      placeRigAnchor(avatarRoot, head, new THREE.Vector3(points[0].x, 1.65, points[0].z))
      const gaitBones: Array<{ bone: THREE.Bone; base: THREE.Euler; amplitude: number; direction: number }> = []
      if (procedural) {
        avatarRoot.traverse((object) => {
          const bone = object as THREE.Bone
          if (!bone.isBone) return
          const normalized = bone.name.toLowerCase().replace(/[^a-z0-9]/g, '')
          if (/(leftupleg|leftupperleg|lupperleg|thighl|jbiplupperleg)$/.test(normalized)) {
            gaitBones.push({ bone, base: bone.rotation.clone(), amplitude: 0.3, direction: 1 })
          }
          if (/(rightupleg|rightupperleg|rupperleg|thighr|jbiprupperleg)$/.test(normalized)) {
            gaitBones.push({ bone, base: bone.rotation.clone(), amplitude: 0.3, direction: -1 })
          }
          if (/(leftarm|leftupperarm|upperarml)$/.test(normalized) || normalized.includes('jbiplupperarm')) {
            gaitBones.push({ bone, base: bone.rotation.clone(), amplitude: 0.14, direction: -1 })
          }
          if (/(rightarm|rightupperarm|upperarmr)$/.test(normalized) || normalized.includes('jbiprupperarm')) {
            gaitBones.push({ bone, base: bone.rotation.clone(), amplitude: 0.14, direction: 1 })
          }
        })
      }
      const startInfo = {
        headAfterPlacement: head.getWorldPosition(new THREE.Vector3()).toArray(),
        walkingClipFound: Boolean(
          walking && (animations.state.actions?.[walking.name] || animations.state.coming?.awaits(walking.name))
        ),
        walkMode: procedural ? 'procedural rig gait for VRM without a walking clip' : 'retargeted GLB walking clip',
        gaitBones: gaitBones.map(({ bone }) => bone.name)
      }
      const prepared = { root: avatarRoot, anchor: head, procedural, walking, gaitBones, restoreFlags, startInfo }
      walkPreparationRef.current = prepared
      window.dispatchEvent(new CustomEvent('companion-astar-status', { detail: 'Ready to run' }))
      return prepared
    }

    w.__harness = {
      /** The model avatars. The roster specs compare this with AvatarOptions, so the drawn orbs are listed apart. */
      listAvatars: () => Object.keys(AvatarOptions),
      /** The drawn avatars (ORB_AVATAR_OPTIONS). selectAvatar and ?avatar= take these names too. */
      listOrbs: () => Object.keys(ORB_AVATAR_OPTIONS),

      /**
       * Every bone in the loaded rig.
       *
       * Added because "does this avatar have hair bones?" is a question about the
       * ASSET, not the code, and there was no way to ask it — which is how a
       * secondary-motion solver nearly shipped against a roster that has nothing
       * for it to solve. Cheap, and it makes rig assumptions checkable.
       */
      listBones: () => {
        const out: string[] = []
        three.scene.traverse((o) => {
          if ((o as THREE.Bone).isBone) out.push(o.name)
        })
        return out
      },
      listClips: () => Object.keys(activeCatalog()),
      currentAvatar: () => AvatarState.get().selectedModel,

      selectAvatar(name: string) {
        const url = avatarSource(name) ?? name
        w.__avatarLoaded = false
        frameRef.current.ready = false
        AvatarState.set((s) => ({ ...s, selectedModel: url }))
        return url
      },

      setShot(shot: Shot) {
        frameRef.current.shot = shot
      },

      /** Place the avatar at the route start and restore its bind pose for a clean overview capture. */
      prepareAStarWalk() {
        if (!prepareAStarWalk()) return false
        return true
      },

      /** Start the QA-only A* demo route around the visible maintenance cart. */
      walkAStarRoute() {
        if (!astarWalkDemo) return false
        const prepared = walkPreparationRef.current ?? prepareAStarWalk()
        if (!prepared) return false
        const { root: avatarRoot, anchor, walking, procedural, gaitBones, restoreFlags, startInfo } = prepared
        const points = ASTAR_WALK_PATH
        const anchorY = 1.65
        walkRouteRef.current = {
          root: avatarRoot, anchor, anchorY, points, index: 1,
          speed: 0.72, startInfo, procedural, gaitBones, elapsed: 0, restoreFlags
        }
        if (walking) animations.actions.performAction({ clip: walking, immediate: true, loopCount: Infinity, blendTime: 300 })
        window.dispatchEvent(new CustomEvent('companion-astar-status', { detail: 'Walking A* route' }))
        return {
          algorithm: 'A*', cells: points.length, start: points[0], goal: points.at(-1),
          ...startInfo
        }
      },

      /** Progress snapshot for the deterministic A* capture driver. */
      walkAStarProgress() {
        const route = walkRouteRef.current
        if (!route) return null
        const anchor = route.anchor.getWorldPosition(new THREE.Vector3())
        return {
          index: route.index,
          total: route.points.length,
          x: anchor.x,
          z: anchor.z,
          y: anchor.y,
          startInfo: route.startInfo,
          complete: route.index >= route.points.length
        }
      },

      /** Project the rig bounds into the camera frustum for screenshot assertions. */
      avatarScreenBounds() {
        let avatarRoot: THREE.Object3D | null = null
        for (const child of three.scene.children) {
          let containsBone = false
          child.traverse((object) => {
            if ((object as THREE.Bone).isBone) containsBone = true
          })
          if (containsBone) { avatarRoot = child; break }
        }
        if (!avatarRoot) return null
        three.scene.updateMatrixWorld(true)
        const bounds = new THREE.Box3().setFromObject(avatarRoot)
        if (bounds.isEmpty()) return null
        const headAnchors: THREE.Object3D[] = []
        avatarRoot.traverse((object) => {
          if (headAnchors.length === 0 && (object as THREE.Bone).isBone && object.name.toLowerCase() === 'head') {
            headAnchors.push(object)
          }
        })
        const headAnchor = (() => {
          const found = headAnchors[0]
          return found?.getWorldPosition(new THREE.Vector3()) ?? bounds.getCenter(new THREE.Vector3())
        })()
        const projected = [
          new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
          new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
          new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.min.z),
          new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
          new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.min.z),
          new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.max.z),
          new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.min.z),
          new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z)
        ].map((point) => point.project(three.camera))
        const xs = projected.map((point) => point.x)
        const ys = projected.map((point) => point.y)
        const minX = Math.min(...xs)
        const maxX = Math.max(...xs)
        const minY = Math.min(...ys)
        const maxY = Math.max(...ys)
        const meshSamples: Array<Record<string, unknown>> = []
        const boneSamples: Array<Record<string, unknown>> = []
        avatarRoot.traverse((object) => {
          if ((object as THREE.Bone).isBone && /hips|spine2|head|leftupleg|rightupleg/i.test(object.name)) {
            boneSamples.push({ name: object.name, world: object.getWorldPosition(new THREE.Vector3()).toArray() })
          }
          const mesh = object as THREE.Mesh
          if (!mesh.isMesh || meshSamples.length >= 12) return
          const world = mesh.getWorldPosition(new THREE.Vector3())
          const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
          meshSamples.push({
            name: mesh.name,
            skinned: (mesh as THREE.SkinnedMesh).isSkinnedMesh,
            visible: mesh.visible,
            frustumCulled: mesh.frustumCulled,
            world: world.toArray(),
            alpha: material?.opacity ?? 1,
            transparent: material?.transparent ?? false
          })
        })
        return {
          minX, maxX, minY, maxY,
          visible: avatarRoot.visible && maxX > -1 && minX < 1 && maxY > -1 && minY < 1,
          rootVisible: avatarRoot.visible,
          rootName: avatarRoot.name,
          rootPosition: avatarRoot.position.toArray(),
          worldPosition: avatarRoot.getWorldPosition(new THREE.Vector3()).toArray(),
          headWorldPosition: headAnchor.toArray(),
          headInCamera: headAnchor.clone().project(three.camera).toArray(),
          boundsMin: bounds.min.toArray(),
          boundsMax: bounds.max.toArray(),
          meshSamples,
          boneSamples
        }
      },

      /** Play a named clip (catalog key or clip.name) as a one-shot over idle. */
      playAnimation(clip: string, opts?: { loopCount?: number; blendTime?: number; speed?: number }) {
        const catalog = activeCatalog()
        const found = catalog[clip] ?? Object.values(catalog).find((c) => c.name === clip)
        if (!found) return false
        animations.actions.performAction({
          clip: found,
          immediate: true,
          loopCount: opts?.loopCount ?? 1,
          blendTime: opts?.blendTime ?? 350,
          speed: opts?.speed
        })
        return true
      },

      /**
       * Isolated capture: stop everything and play ONLY this clip, cleanly looping from
       * t=0 at full weight, bypassing the idle/greet/queue interplay. Returns the clip
       * duration in ms so the capture window can be exactly one seam-free pass. For a clip
       * that is still loading that is a promise, which `page.evaluate` waits for.
       */
      captureClip: function capture(clip: string): number | Promise<number> {
        const catalog = activeCatalog()
        const found = catalog[clip] ?? Object.values(catalog).find((c) => c.name === clip)
        const st = animations.state
        const action = found && st.actions?.[found.name]
        if (found && !action && st.coming?.awaits(found.name)) {
          st.coming.hurry(found.name)
          return new Promise<void>((go) => setTimeout(go, 20)).then(() => capture(clip))
        }
        if (!action) return 0
        Object.values(st.actions ?? {}).forEach((a) => a && a.stop())
        action.reset()
        action.setLoop(THREE.LoopRepeat, Infinity)
        action.clampWhenFinished = false
        action.setEffectiveTimeScale(1)
        action.setEffectiveWeight(1)
        action.play()
        // Pin service state so the per-frame update() doesn't advance/queue over it.
        st.currentClip = { ...found, loopCount: Infinity, speed: 1 }
        st.isTransitioning = false
        st.transitionProgress = 0
        st.transitionDuration = 0
        st.previousClipName = undefined
        if (st.queue) st.queue.length = 0
        st.cyclingState.cyclingEnabled = false
        return Math.round((action.getClip?.()?.duration ?? found.duration / 1000) * 1000)
      },

      /** Play a random clip of a category (idle|gesture|expression|action|...). */
      playCategory(category: string, opts?: { loopCount?: number; blendTime?: number }) {
        const clip = getRandomClip(category as AnimationClip['category'], activeCatalog())
        if (!clip) return false
        animations.actions.performAction({
          clip,
          immediate: true,
          loopCount: opts?.loopCount ?? 1,
          blendTime: opts?.blendTime ?? 350
        })
        return clip.name
      },

      setEmote(emotion: string, relaxTime = 4000) {
        emotes.actions.performAction({ emotion: emotion as EmotionType, relaxTime })
        return true
      },

      /** The speech source this page runs on, so a run can assert it got the one it asked for. */
      speechMode() {
        return { ...speechMode, silencedOutput }
      },

      /** Drive lip-sync from text (synthetic whisper timing). */
      speak(text: string) {
        visemes.actions.reset()
        return tts.actions.speak(text)
      },

      /** Read the live speech driver used by the rendered AvatarModel. */
      speechInfo() {
        const info = tts.actions.getCurrentSpeechInfo()
        const queue = tts.actions.getQueueStatus()
        return {
          text: info.text,
          duration: info.duration,
          startTime: info.startTime,
          hasAnalyser: Boolean(tts.actions.getAnalyser()),
          queueLength: queue.queueLength,
          isProcessing: queue.isProcessing,
          stateSpeaking: tts.state.isSpeaking,
          stateQueue: tts.state.audioQueue
        }
      },

      /** Sample the analyser so tests can prove the browser produced audio energy. */
      audioMetrics() {
        const analyser = tts.actions.getAnalyser()
        if (!analyser) return { hasAnalyser: false, mean: 0, peak: 0 }
        const data = new Uint8Array(analyser.frequencyBinCount)
        analyser.getByteFrequencyData(data)
        const peak = data.reduce((max, value) => Math.max(max, value), 0)
        const mean = data.length > 0 ? data.reduce((sum, value) => sum + value, 0) / data.length : 0
        return { hasAnalyser: true, mean, peak }
      },

      /** Snapshot live morphs and posture for render-level assertions. */
      faceSnapshot() {
        let maxMorph = 0
        let jawOpen = 0
        let blink = 0
        let gaze = 0
        let vrmMouth = 0
        const mouth: Record<string, number> = {}
        const boneRotations: Record<string, { x: number; y: number; z: number }> = {}
        three.scene.traverse((object) => {
          const mesh = object as THREE.Mesh
          if (mesh.morphTargetInfluences && mesh.morphTargetDictionary) {
            mesh.morphTargetInfluences.forEach((value) => {
              maxMorph = Math.max(maxMorph, Math.abs(value))
            })
            for (const key of ['jawOpen', 'mouthOpen', 'viseme_aa']) {
              const index = morphIndices(mesh)[key]
              if (index !== undefined) {
                const value = mesh.morphTargetInfluences[index] ?? 0
                mouth[key] = Math.max(mouth[key] ?? 0, value)
                jawOpen = Math.max(jawOpen, value)
              }
            }
            for (const key of ['eyeBlinkLeft', 'eyeBlinkRight', 'Blink', 'blink']) {
              const index = morphIndices(mesh)[key]
              if (index !== undefined) blink = Math.max(blink, mesh.morphTargetInfluences[index] ?? 0)
            }
            for (const key of [
              'eyeLookInLeft',
              'eyeLookInRight',
              'eyeLookOutLeft',
              'eyeLookOutRight',
              'eyeLookUpLeft',
              'eyeLookUpRight',
              'eyeLookDownLeft',
              'eyeLookDownRight'
            ]) {
              const index = morphIndices(mesh)[key]
              if (index !== undefined) gaze = Math.max(gaze, mesh.morphTargetInfluences[index] ?? 0)
            }
          }
          const bone = object as THREE.Bone
          if (bone.isBone && ['Head', 'Neck', 'Spine2', 'LeftArm', 'RightArm'].includes(bone.name)) {
            boneRotations[bone.name] = {
              x: Number(bone.rotation.x.toFixed(4)),
              y: Number(bone.rotation.y.toFixed(4)),
              z: Number(bone.rotation.z.toFixed(4))
            }
          }
        })
        const expressionManager = visemes.state.viseme?.vrm?.expressionManager
        if (expressionManager) {
          for (const name of ['aa', 'ee', 'ih', 'oh', 'ou']) {
            try {
              vrmMouth = Math.max(vrmMouth, expressionManager.getValue(name) ?? 0)
            } catch {
              // Some VRM expression managers expose a name without a readable value.
            }
          }
        }
        return {
          maxMorph: Number(maxMorph.toFixed(4)),
          jawOpen: Number(jawOpen.toFixed(4)),
          mouth: Object.fromEntries(Object.entries(mouth).map(([key, value]) => [key, Number(value.toFixed(4))])),
          vrmMouth: Number(vrmMouth.toFixed(4)),
          blink: Number(blink.toFixed(4)),
          gaze: Number(gaze.toFixed(4)),
          boneRotations,
          speech: {
            text: tts.actions.getCurrentSpeechInfo().text,
            hasAnalyser: Boolean(tts.actions.getAnalyser())
          }
        }
      },

      /** Introspect the live animation mixer (for mixing/crossfade QA). */
      debugActions() {
        const s = animations.state
        const acts: Record<string, THREE.AnimationAction> = s.actions || {}
        const live = Object.entries(acts)
          .map(([name, a]) => ({
            name,
            w: Number((a.getEffectiveWeight?.() ?? a.weight ?? 0).toFixed(3)),
            t: Number((a.time ?? 0).toFixed(2)),
            run: !!a.isRunning?.()
          }))
          .filter((x) => x.w > 0.001 || x.run)
        return {
          current: s.currentClip?.name ?? null,
          transitioning: !!s.isTransitioning,
          queue: s.queue?.length ?? 0,
          live
        }
      },

      // ---- direct rig control (for crisp, deterministic FACE tests) ----
      // Toggle the per-frame services so direct morph writes aren't overwritten.
      setServices(flags: { visemes?: boolean; emotes?: boolean; animations?: boolean; dynamics?: boolean }) {
        AvatarState.set((s) => ({
          ...s,
          visemesEnabled: flags.visemes ?? s.visemesEnabled,
          emotesEnabled: flags.emotes ?? s.emotesEnabled,
          animationsEnabled: flags.animations ?? s.animationsEnabled,
          dynamicsEnabled: flags.dynamics ?? s.dynamicsEnabled
        }))
      },

      /** Every morph-target name on the avatar (visemes + ARKit) — diagnostic. */
      faceMorphs() {
        const names = new Set<string>()
        three.scene.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (mesh.morphTargetDictionary) Object.keys(mesh.morphTargetDictionary).forEach((n) => names.add(n))
        })
        return [...names].sort()
      },

      /** Directly set GLB morph influences: {morphName: value}. Returns #applied. */
      /**
       * Drive facial weights deterministically for a capture.
       *
       * Publishes to the compositor's OVERRIDE layer rather than writing morph
       * influences directly: the compositor writes the face every frame now, so
       * a direct poke would be released back to rest before the shutter opened.
       * Going through the same path the product uses also means these captures
       * are evidence about the shipping pipeline, not about a test back door.
       *
       * Returns the number of entries the loaded rig can actually drive, so a
       * capture against a head that lacks the morph fails loudly instead of
       * silently photographing a neutral face.
       */
      setMorph(entries: Record<string, number>) {
        setFaceOverride({ ...(getFaceOverride() ?? {}), ...entries })
        let drivable = 0
        three.scene.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.morphTargetDictionary) return
          for (const name of Object.keys(entries)) {
            if (morphIndices(mesh)[name] !== undefined) drivable++
          }
        })
        return drivable
      },

      /** Zero all morph influences (reset the face). */
      /**
       * Drop the scripted override and let the autonomous producers have the face
       * back. The compositor releases every key the override was holding, so the
       * face returns to rest on its own ramp rather than snapping to zero.
       */
      clearMorphs() {
        setFaceOverride(null)
        three.scene.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (mesh.morphTargetInfluences) mesh.morphTargetInfluences.fill(0)
        })
      },

      /**
       * Which layer won each facial region on the last rendered frame.
       *
       * The regression surface for face arbitration: a test asserts that speech
       * owned the jaw during an utterance, instead of a human squinting at a WebP.
       */
      compositorTrace() {
        return getFaceCompositorTrace()
      },

      /** Why the mouth is (or is not) moving — see FaceSpeechDebug. */
      speechDebug() {
        return getFaceSpeechDebug()
      },

      /** The Green Orb's last frame (voice, glow, rings), or null when a model avatar is loaded. */
      orbSnapshot: () => getOrbSnapshot(),

      /**
       * Drive the conversational state the dynamics engine branches on.
       * Until this was threaded through, the avatar was only ever told
       * 'speaking' or 'idle', so listening/thinking behaviour never ran.
       */
      setConversationStatus(status: 'loading' | 'idle' | 'listening' | 'thinking' | 'speaking') {
        setConversationStatus(status)
      },

      /** VRM expression names + current values (diagnose VRM face driving). */
      vrmExpressions() {
        const em = visemes.state.viseme?.vrm?.expressionManager
        if (!em) return { vrm: false, note: 'no VRM expressionManager on this avatar' }
        const names = Object.keys(em.expressionMap || {})
        const values: Record<string, number> = {}
        for (const n of names) {
          try {
            values[n] = Number((em.getValue(n) ?? 0).toFixed(2))
          } catch {
            // Expression present in the map but unreadable — skip it rather than
            // failing the whole diagnostic dump.
          }
        }
        return { vrm: true, names, values }
      }
    }
    w.__harnessReady = true
    return () => {
      delete w.__harness
      w.__harnessReady = false
    }
    }, [visemes, emotes, animations, tts, three])

  useFrame((_, delta) => {
    const route = walkRouteRef.current
    if (!route) return
    const target = route.points[route.index]
    if (!target) {
      walkRouteRef.current = null
      if (route.procedural) {
        for (const { bone, base } of route.gaitBones) bone.rotation.copy(base)
        AvatarState.set((state) => ({ ...state, ...route.restoreFlags }))
        animations.actions.setEnabled(route.restoreFlags.animationsEnabled)
      }
      walkPreparationRef.current = null
      const idle = getIdleClip(activeCatalog())
      if (idle && route.restoreFlags.animationsEnabled) {
        animations.actions.performAction({ clip: idle, immediate: true, loopCount: Infinity, blendTime: 450 })
      }
      window.dispatchEvent(new CustomEvent('companion-astar-status', { detail: 'Route complete · avatar returned to idle' }))
      return
    }

    const anchorPosition = route.anchor.getWorldPosition(new THREE.Vector3())
    const dx = target.x - anchorPosition.x
    const dz = target.z - anchorPosition.z
    const distance = Math.hypot(dx, dz)
    // Keep motion close to real time on the low-FPS software XR/browser runtimes
    // used for QA. A 50 ms cap made a 1 FPS frame advance only 3.6 cm, turning a
    // seven-second route into a multi-minute capture. The 500 ms cap still bounds
    // catch-up after a pause without making a stalled frame freeze the walk.
    const step = route.speed * Math.min(delta, 0.5)
    if (route.procedural) {
      route.elapsed += Math.min(delta, 0.1)
      const gait = Math.sin(route.elapsed * 9)
      for (const { bone, base, amplitude, direction } of route.gaitBones) {
        bone.rotation.set(base.x + gait * amplitude * direction, base.y, base.z)
      }
    }
    if (distance <= Math.max(step, 0.025)) {
      placeRigAnchor(route.root, route.anchor, new THREE.Vector3(target.x, route.anchorY, target.z))
      route.index++
    } else if (distance > 1e-5) {
      route.root.rotation.y = Math.atan2(dx, dz)
      placeRigAnchor(route.root, route.anchor, new THREE.Vector3(
        anchorPosition.x + (dx / distance) * step,
        route.anchorY,
        anchorPosition.z + (dz / distance) * step
      ))
    }
  })

  return (
    <>
      {astarWalkDemo ? (
        <>
          <MachineRoomLight castShadow={false} mapSize={0} figure={1} toon={false} />
          <DatacenterDiorama />
          <AStarWalkRoute />
          <MaintenanceCart />
        </>
      ) : (
        <>
          <ambientLight intensity={0.75} />
          <directionalLight position={[2.5, 4, 3]} intensity={1.25} />
          <directionalLight position={[-2, 1, -2]} intensity={0.35} />
          <StudioEnvironment />
        </>
      )}
      <CameraRig frameRef={frameRef} />
      <Suspense fallback={null}>
        <AvatarModel
          visemeService={visemes}
          emoteService={emotes}
          animationService={animations}
          ttsService={ttsDriver}
          onHeadLocated={(target, position) => {
            const head = new THREE.Vector3(...target)
            const forward = new THREE.Vector3(...position).sub(head)
            frameRef.current.head = head
            frameRef.current.forward = forward
            frameRef.current.ready = true
            window.__avatarLoaded = true
          }}
        />
      </Suspense>
    </>
  )
}

function AStarWalkRoute() {
  const points = useMemo(() => ASTAR_WALK_PATH.map((point) => new THREE.Vector3(point.x, 0.055, point.z)), [])
  return (
    <>
      <Line points={points} color="#29e4c6" lineWidth={2.5} transparent opacity={0.92} />
      <mesh position={[WALK_START.x, 0.075, WALK_START.z]}>
        <sphereGeometry args={[0.085, 16, 12]} />
        <meshBasicMaterial color="#a5f3fc" />
      </mesh>
      <mesh position={[WALK_GOAL.x, 0.075, WALK_GOAL.z]}>
        <sphereGeometry args={[0.11, 16, 12]} />
        <meshBasicMaterial color="#f7a86c" />
      </mesh>
    </>
  )
}

/** Floor-level obstacle used by the A* QA route, styled as a period service cart. */
function MaintenanceCart() {
  return (
    <group name="A-star route obstacle: maintenance cart" position={[0, 0, WALK_Z]}>
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.04, 0.16, 0.66]} />
        <meshStandardMaterial color="#424d50" metalness={0.68} roughness={0.42} />
      </mesh>
      <mesh position={[0.02, 0.66, -0.05]} castShadow receiveShadow>
        <boxGeometry args={[0.67, 0.78, 0.48]} />
        <meshStandardMaterial color="#9a693f" metalness={0.22} roughness={0.72} />
      </mesh>
      <mesh position={[-0.42, 0.62, 0.2]} castShadow receiveShadow>
        <boxGeometry args={[0.11, 0.72, 0.08]} />
        <meshStandardMaterial color="#78888a" metalness={0.74} roughness={0.33} />
      </mesh>
      {[-0.38, 0.38].flatMap((x) => [-0.22, 0.22].map((z) => (
        <mesh key={`${x}:${z}`} position={[x, 0.095, z]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.095, 0.095, 0.06, 16]} />
          <meshStandardMaterial color="#141a1c" roughness={0.85} />
        </mesh>
      )))}
    </group>
  )
}

export function AvatarHarness() {
  const [walkStatus, setWalkStatus] = useState('Ready to run')
  useEffect(() => {
    if (!astarWalkDemo) return
    const onStatus = (event: Event) => setWalkStatus(String((event as CustomEvent).detail ?? 'Ready to run'))
    window.addEventListener('companion-astar-status', onStatus)
    return () => window.removeEventListener('companion-astar-status', onStatus)
  }, [])

  const runWalk = () => {
    const start = window.__harness?.walkAStarRoute as (() => unknown) | undefined
    if (!start) return
    const result = start()
    if (!result) setWalkStatus('Avatar or walking clip is still loading')
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: transparent ? 'transparent' : '#0a1416' }}>
      <Canvas
        frameloop="always"
        gl={{ alpha: transparent, antialias: true, preserveDrawingBuffer: true }}
        camera={{ position: [0, 1.5, 2.5], fov: 30 }}
        dpr={[1, 2]}
      >
        <HarnessScene />
      </Canvas>
      {astarWalkDemo && (
        <section style={{
          position: 'absolute', top: 18, left: 18, width: 330, padding: '16px 18px',
          color: '#e7f4f2', background: 'rgba(6, 18, 21, 0.84)', border: '1px solid rgba(89, 230, 208, .45)',
          borderRadius: 12, fontFamily: 'system-ui, sans-serif', boxShadow: '0 12px 42px rgba(0,0,0,.3)'
        }}>
          <div style={{ fontSize: 11, letterSpacing: '.14em', textTransform: 'uppercase', color: '#65e6d2' }}>Avatar navigation QA</div>
          <h1 style={{ fontSize: 19, margin: '6px 0 4px' }}>A* walk · 1970s research datacenter</h1>
          <p style={{ margin: '0 0 10px', fontSize: 12, opacity: .82 }}>8-neighbor grid · 0.25 m cells · 0.75 m obstacle clearance</p>
          <button type="button" onClick={runWalk} style={{
            padding: '8px 12px', border: 0, borderRadius: 7, color: '#03201c', background: '#6ee7d2',
            fontWeight: 700, cursor: 'pointer'
          }}>Run A* walking route</button>
          <div role="status" aria-live="polite" style={{ marginTop: 9, fontSize: 12 }}>{walkStatus}</div>
        </section>
      )}
    </div>
  )
}
