import { distance } from '@ci-avatar/engine/walk'
import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import { ORB_BODIES } from './orbBodies'
import { orbDesignFor } from './orbCatalog'
import { setOrbSnapshot, type OrbSnapshot } from './orbDebug'
import { OrbMotion } from './orbMotion'
import { ORB_BILLBOARD_VERTEX, ORB_SHADE_FRAGMENT } from './orbShaders'
import { createOrbUniforms, ORB_BLENDING } from './orbUniforms'
import { OrbVoice } from './orbVoice'
import { ConversationStatusState } from '../../../../services/conversation/conversationStatus'
import { director, onStageEvent, sight } from '../../../../services/stage'
import { talkAnalyser } from '../../../../services/talk/talkService'
import { setVoicePosition } from '../../../../services/tts/audioGraph'
import type { useTTSService } from '../../../../services/tts/ttsService'
import { AudioLipSync } from '../../../../services/visemes/audioLipSync'
import { standInScene } from '../avatarInScene'

/** Height of the avatar's centre, metres: a little under a standing eye line, where a companion would float. */
export const ORB_CENTRE_HEIGHT = 1.45
/** What a visitor can touch, metres from the centre. */
const TOUCH_RADIUS = 0.1
/** The point light's strength at full glow, candela. It shows in a room whose surfaces take light (Bay 07). */
const LIGHT_CANDELA = 1.6
/**
 * A drawn avatar parks the camera this much further back than a head does: the speech rings spread to about three times
 * the ball's radius, and at the bust's 0.5 m they would leave the frame.
 */
const ORB_FRAMING = 1.25
/** In a room the camera stands further back, and the avatar grows with its distance, up to this size. */
const LARGEST = 2
/** How wide the dark patch behind it is, metres. */
const SHADE_WIDTH = 0.85
/** Seconds the avatar takes to fade in when it is chosen. */
const FADE_IN = 0.6
/**
 * Grace after an utterance's nominal end during which a text-only voice (browser speechSynthesis, which has no audio
 * graph) still counts as speaking. The same slack AvatarModel allows.
 */
const SPEECH_TAIL_SECONDS = 0.25

/**
 * A voice with no audio graph to measure (browser speechSynthesis): a syllable-rate pulse, so the avatar still answers.
 * Two sines at unrelated rates, so the pulse does not read as a metronome.
 */
const syllablePulse = (elapsed: number): number =>
  0.3 + 0.45 * Math.abs(Math.sin(elapsed * 7.3)) * (0.6 + 0.4 * Math.abs(Math.sin(elapsed * 2.1 + 1)))

function useReducedMotion(): React.RefObject<boolean> {
  const reduced = useRef(false)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduced.current = media.matches
    const onChange = (event: MediaQueryListEvent) => {
      reduced.current = event.matches
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return reduced
}

export interface OrbAvatarProps {
  /** Attached to a skeletal avatar. Its head joint places the voice and its arms provide the hands. */
  mounted?: boolean
  /** The `orb:` source that chose this avatar. */
  source: string
  ttsService?: {
    actions: Pick<ReturnType<typeof useTTSService>['actions'], 'getAnalyser' | 'getCurrentSpeechInfo' | 'getSpeechTimings'>
  }
  /** Called once the orb is placed, with a camera target and position, exactly as AvatarModel does for a head. */
  onHeadLocated?: (target: [number, number, number], position: [number, number, number]) => void
  cameraDistance?: number
  cameraTargetDrop?: number
  /** Place the voice at the orb, as AvatarModel places it at the head. */
  spatialAudio?: boolean
  /** How much this device can draw, 0..1 (RenderQuality.drawnDetail). */
  detail?: number
  /** Whether a room is drawn behind it, rather than the page. */
  inRoom?: boolean
}

/**
 * An avatar drawn in code: the shell every one of them shares.
 *
 * It listens to the same signals as the face of a model avatar: the voice's analyser (TTS, or a live talk reply) and
 * the conversation status. OrbMotion turns those into a look, and the shell writes the look into the uniforms that the
 * body's shaders read (OrbUniforms). The body, named by the catalogue, only draws.
 */
export function OrbAvatar({
  source,
  mounted = false,
  ttsService,
  onHeadLocated,
  cameraDistance = 0.5,
  cameraTargetDrop = 0,
  spatialAudio = false,
  detail = 1,
  inRoom = false
}: OrbAvatarProps) {
  const anchorRef = useRef<THREE.Group>(null)
  const floatRef = useRef<THREE.Group>(null)
  const lightRef = useRef<THREE.PointLight>(null)
  const ttsRef = useRef(ttsService)
  ttsRef.current = ttsService
  const onHeadLocatedRef = useRef(onHeadLocated)
  onHeadLocatedRef.current = onHeadLocated
  const reducedMotion = useReducedMotion()

  const { palette, body, size: own = 1, shade = 0 } = orbDesignFor(source)
  const Body = ORB_BODIES[body]
  const size = own * THREE.MathUtils.clamp(1.4 * cameraDistance, 1, LARGEST)
  const motion = useMemo(() => new OrbMotion(), [])
  // A light has nothing to wave or smile with, and flares up instead. On a stage a tap on it asks for that, too.
  useEffect(
    () =>
      onStageEvent((event) => {
        if (['perform', 'feel', 'met'].includes(event.type)) motion.poke()
      }),
    [motion]
  )
  const voice = useMemo(() => new OrbVoice(), [])
  const uniforms = useMemo(() => createOrbUniforms(palette), [palette])
  const shadeUniforms = useMemo(() => ({ uShade: { value: shade }, uOpacity: uniforms.uOpacity }), [shade, uniforms])
  useEffect(
    () => () => {
      uniforms.uSpectrum.value.dispose()
      uniforms.uWave.value.dispose()
    },
    [uniforms]
  )
  const listener = useRef<{ analyser: AnalyserNode; lipSync: AudioLipSync } | null>(null)
  const age = useRef(0)
  const snapshot = useRef<OrbSnapshot>({
    frame: 0,
    status: 'idle',
    speaking: false,
    hasAnalyser: false,
    voice: 0,
    glow: 0,
    scale: 1,
    rings: 0
  })
  useEffect(() => {
    setOrbSnapshot(snapshot.current)
    return () => setOrbSnapshot(null)
  }, [])

  // Frame the avatar the way AvatarModel frames a head, and put the voice there in a room.
  useEffect(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    anchor.updateWorldMatrix(true, false)
    const centre = new THREE.Vector3().setFromMatrixPosition(anchor.matrixWorld)
    const facing = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(anchor.getWorldQuaternion(new THREE.Quaternion()))
      .normalize()
    // A portrait has shoulders but no feet. Keep the face near eye level in a full-height room.
    const drop = body === 'neural' ? Math.min(cameraTargetDrop, 0.17) : cameraTargetDrop
    const target = centre.clone().add(new THREE.Vector3(0, -drop, 0))
    const position = centre.clone().add(facing.multiplyScalar(cameraDistance * ORB_FRAMING))
    onHeadLocatedRef.current?.(
      target.toArray() as [number, number, number],
      position.toArray() as [number, number, number]
    )
    setVoicePosition(spatialAudio ? (centre.toArray() as [number, number, number]) : null)
    return standInScene()
  }, [cameraDistance, cameraTargetDrop, spatialAudio, body])

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return

    // The voice: the TTS analyser, or a live talk reply's. Rebuild the reader when the analyser changes, and drop it
    // when the graph goes, or it goes on reporting its last reading against a dead node.
    const tts = ttsRef.current
    const analyser = tts?.actions.getAnalyser() ?? talkAnalyser()
    if (!analyser) listener.current = null
    else if (listener.current?.analyser !== analyser) listener.current = { analyser, lipSync: new AudioLipSync(analyser) }
    const audio = listener.current?.lipSync.update() ?? null

    const info = tts?.actions.getCurrentSpeechInfo()
    const elapsed =
      info && info.startTime > 0
        ? (info.audioContext ? info.audioContext.currentTime : performance.now() / 1000) - info.startTime
        : Number.POSITIVE_INFINITY
    const textSpeaking = !analyser && Boolean(info?.text) && elapsed < (info?.duration ?? 0) + SPEECH_TAIL_SECONDS
    const speaking = Boolean(audio?.isSpeaking) || textSpeaking
    uniforms.portrait.value =
      body === 'neural'
        ? {
            audio,
            text: info?.text ?? '',
            startTime: info?.startTime ?? 0,
            elapsed,
            duration: info?.duration ?? 0,
            timings: tts?.actions.getSpeechTimings?.() ?? null,
            reducedMotion: reducedMotion.current
          }
        : null
    const energy = audio?.isSpeaking ? audio.energy : textSpeaking ? syllablePulse(elapsed) : 0

    // Where somebody else would hold a palm out, a hand meets the light itself, on the visitor's side of it.
    if (!mounted) {
      const { palm, position } = director
      const { visitor } = sight
      const near = (TOUCH_RADIUS * size * sight.size) / Math.max(TOUCH_RADIUS, distance(position, visitor))
      sight.palm =
        palm && palm.way !== 'up'
          ? {
              x: position.x + (visitor.x - position.x) * near,
              y: ORB_CENTRE_HEIGHT * sight.size,
              z: position.z + (visitor.z - position.z) * near
            }
          : undefined
    }
    const status = ConversationStatusState.get().status
    const frame = motion.step(
      { status, speaking, energy, high: audio?.highBand ?? 0, reducedMotion: reducedMotion.current },
      delta
    )
    const published = snapshot.current
    published.frame += 1
    published.status = status
    published.speaking = speaking
    published.hasAnalyser = Boolean(analyser)
    published.voice = frame.voice
    published.glow = frame.glow
    published.scale = frame.scale
    published.rings = frame.rings.length

    const seconds = Math.min(delta, 0.1)
    age.current += seconds
    uniforms.uOpacity.value = Math.min(1, age.current / FADE_IN)
    uniforms.uFlow.value = frame.flow
    uniforms.uOrbit.value = frame.orbit
    uniforms.uChurn.value = frame.churn
    uniforms.uGlow.value = frame.glow
    uniforms.uScale.value = frame.scale
    uniforms.uVoice.value = frame.voice
    uniforms.uSparkle.value = frame.sparkle
    uniforms.uListen.value = frame.listen
    uniforms.uThink.value = frame.think
    uniforms.uSpeak.value = frame.speak
    uniforms.uPoke.value = frame.poke
    uniforms.uRings.value.forEach((slot, i) => slot.set(frame.rings[i]?.age ?? 0, frame.rings[i]?.strength ?? 0))
    const layer = state.gl.xr.isPresenting ? state.gl.xr.getBaseLayer() : null
    const height = layer && 'framebufferHeight' in layer ? layer.framebufferHeight : state.gl.domElement.height
    uniforms.uHalfHeight.value = height / 2

    voice.update(analyser, energy, seconds)
    for (const [texture, values] of [
      [uniforms.uSpectrum.value, voice.spectrum],
      [uniforms.uWave.value, voice.wave]
    ] as const) {
      texture.image.data?.set(values)
      texture.needsUpdate = true
    }

    floatRef.current?.position.set(frame.drift, frame.lift, 0)
    if (lightRef.current) lightRef.current.intensity = LIGHT_CANDELA * frame.light * uniforms.uOpacity.value
  })

  // The rig and the splat files share the same Suspense boundary. Never reveal a headless body.
  if (mounted) return <Body source={source} uniforms={uniforms} detail={detail} mounted />
  return (
    <group ref={anchorRef} position={[0, ORB_CENTRE_HEIGHT, 0]} scale={size} name="orb-avatar">
      <group ref={floatRef}>
        {inRoom && shade > 0 && (
          <mesh renderOrder={5} frustumCulled={false}>
            <planeGeometry args={[SHADE_WIDTH, SHADE_WIDTH]} />
            <shaderMaterial vertexShader={ORB_BILLBOARD_VERTEX} fragmentShader={ORB_SHADE_FRAGMENT} uniforms={shadeUniforms} {...ORB_BLENDING} />
          </mesh>
        )}
        <Suspense fallback={null}>
          <Body source={source} uniforms={uniforms} detail={detail} />
        </Suspense>
        {/* What the visitor touches. It is never seen: a body is mostly light, with nothing solid to hit. */}
        <mesh
          onClick={(event) => {
            event.stopPropagation()
            motion.poke()
          }}
        >
          <sphereGeometry args={[TOUCH_RADIUS, 16, 12]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} />
        </mesh>
        <pointLight ref={lightRef} color={palette.bright} intensity={0} distance={3} decay={2} />
      </group>
    </group>
  )
}
