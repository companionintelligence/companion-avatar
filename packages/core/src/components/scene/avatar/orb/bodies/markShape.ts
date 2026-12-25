import * as THREE from 'three'

import { seededRandom } from '../orbRandom'
import type { OrbUniforms } from '../orbUniforms'

/**
 * The shape and the movement of the Companion avatar: the round mark of the logo as a funnel of 24 tiles.
 *
 * The logo draws a funnel that goes in and bends to the right: four circles, the seams between eight tiles a ring, and a
 * dark opening. Here the four circles are hoops in space, a cubic curve runs through them, and the shader lays the tiles
 * on it (markShaders.ts). Lengths are in radii of the outer circle.
 */

export const MARK_RINGS = 3
/** Tiles in a ring. */
export const MARK_TILES = 8
const TILE_TURN = (Math.PI * 2) / MARK_TILES

/** A circle the funnel passes through. */
export interface MarkHoop {
  radius: number
  /** How far its centre lies to the side the mark looks to. */
  shift: number
  /** Towards the visitor. Negative is into the funnel. */
  depth: number
  /** How far it is turned to that side, radians. */
  turn: number
}

/**
 * The logo's own circles, from the outer edge to the opening. Fitted to the 18 tiles of
 * apps/web/public/assets/2024_CI__Logo_Banner_Color.svg, seen from 8.7 radii away, where the studio's camera stands.
 * The logo is flat, so the depths are ours.
 */
export const LOGO_HOOPS: readonly MarkHoop[] = [
  { radius: 1, shift: 0, depth: 0, turn: 0 },
  { radius: 0.609, shift: 0.283, depth: -0.32, turn: 0 },
  { radius: 0.42, shift: 0.565, depth: -0.6, turn: 0 },
  { radius: 0.457, shift: 0.676, depth: -1.1, turn: 0.92 }
]
/** The same funnel looking straight at the visitor. */
export const FRONT_HOOPS: readonly MarkHoop[] = [
  { radius: 1, shift: 0, depth: 0, turn: 0 },
  { radius: 0.7, shift: 0, depth: -0.3, turn: 0 },
  { radius: 0.48, shift: 0, depth: -0.56, turn: 0 },
  { radius: 0.31, shift: 0, depth: -0.8, turn: 0 }
]
/** In the logo the tiles on the far side of the bend are wider. A seam at angle a is drawn at a + this * sin(a). */
export const LOGO_SPREAD = 0.12
/** How much of each hoop's radius is lost when the iris shuts. */
const SHUT = [0, 0.22, 0.55, 0.96]

/**
 * The four hoops for a mark that looks aside by `aside` (1 is the logo, 0 straight ahead) with its iris shut by `shut`
 * (0 is at rest, 1 closed, below 0 wide open).
 */
export function markHoops(aside: number, shut: number): MarkHoop[] {
  return FRONT_HOOPS.map((front, i) => {
    const logo = LOGO_HOOPS[i]
    const mix = (key: keyof MarkHoop) => front[key] + (logo[key] - front[key]) * aside
    return { radius: mix('radius') * (1 - SHUT[i] * shut), shift: mix('shift'), depth: mix('depth'), turn: mix('turn') }
  })
}

/**
 * The cubic curve through the four hoops. Multiplied by (1, v, v², v³) the matrix gives (radius, shift, depth, turn) at v,
 * which is 0 at the outer hoop and 3 at the opening.
 */
export function hoopCurve(hoops: readonly MarkHoop[], out = new THREE.Matrix4()): THREE.Matrix4 {
  const row = (key: keyof MarkHoop): [number, number, number, number] => {
    const [a, b, c, d] = hoops.map((hoop) => hoop[key])
    return [a, (-11 * a) / 6 + 3 * b - 1.5 * c + d / 3, a - 2.5 * b + 2 * c - 0.5 * d, -a / 6 + 0.5 * b - 0.5 * c + d / 6]
  }
  return out.set(...row('radius'), ...row('shift'), ...row('depth'), ...row('turn'))
}

/**
 * One tile: a box with round edges, as a recipe for the vertex shader. `position` is a point of the box inside the round
 * edges, -1..1 on each axis, and `normal` leads from it to the surface. The shader stretches the first to the tile's size
 * and the second to the radius of the edge, so the edges stay as round however large the tile is.
 */
export function tileGeometry(across: number, along: number, edge: number): THREE.BufferGeometry {
  /** The points along one side: how far along, and how far the surface has turned to that side. */
  const side = (flat: number) => {
    const points: [number, number][] = []
    for (let i = 0; i <= edge; i++) points.push([-1, -Math.tan((Math.PI / 4) * (1 - i / edge))])
    for (let i = 1; i < flat; i++) points.push([-1 + (2 * i) / flat, 0])
    for (let i = 0; i <= edge; i++) points.push([1, Math.tan((Math.PI / 4) * (i / edge))])
    return points
  }
  const sides = [side(across), side(along), side(1)]
  const positions: number[] = []
  const normals: number[] = []
  const index: number[] = []
  const normal = new THREE.Vector3()
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3
    const v = (axis + 2) % 3
    for (const facing of [-1, 1]) {
      const first = positions.length / 3
      for (const [atV, turnV] of sides[v]) {
        for (const [atU, turnU] of sides[u]) {
          const point = [0, 0, 0]
          point[axis] = facing
          point[u] = atU
          point[v] = atV
          positions.push(...point)
          normal.setComponent(axis, facing).setComponent(u, turnU).setComponent(v, turnV).normalize()
          normals.push(normal.x, normal.y, normal.z)
        }
      }
      const width = sides[u].length
      for (let j = 0; j < sides[v].length - 1; j++) {
        for (let i = 0; i < width - 1; i++) {
          const a = first + j * width + i
          const [b, c, d] = [a + 1, a + width, a + width + 1]
          if (facing > 0) index.push(a, b, c, b, d, c)
          else index.push(a, c, b, b, c, d)
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(index)
  return geometry
}

/** What the shaders need besides OrbUniforms. */
export interface MarkUniforms extends OrbUniforms {
  /** hoopCurve() of the hoops now. */
  uHoops: { value: THREE.Matrix4 }
  /** The direction the mark looks to, across the picture, and in z how much wider the tiles on that side are. */
  uGaze: { value: THREE.Vector3 }
  /** How far each ring has turned, radians, outer ring first. */
  uTurn: { value: THREE.Vector3 }
  /** How far the seams wind round on their way in, radians a ring. */
  uTwist: { value: number }
  /** How loud the voice is at this moment, 0..1. It falls between two syllables, which uVoice hardly does. */
  uSyllable: { value: number }
  /** Strength of the light deep inside. */
  uLight: { value: number }
}

/** Speeds of the three rings while it thinks, steps per unit of flow. Neighbours turn against each other. */
const LOCK_SPEEDS = [0.42, -0.6, 0.85]
/** How much of that is left at rest. */
const LOCK_IDLE = 0.1
/** A ring snaps to its next place like a combination lock: a spring, a little underdamped. */
const LOCK_STIFFNESS = 260
const LOCK_DAMPING = 20

/** Loudness of a row of samples around 128, 0..1. */
export function loudness(wave: ArrayLike<number>): number {
  let sum = 0
  for (let i = 0; i < wave.length; i++) sum += (wave[i] - 128) ** 2
  return Math.min(1, 5 * Math.sqrt(sum / wave.length) / 128)
}

/** How far the whole mark turns after a visitor who walks round it, radians. */
const LOOK_YAW = 1.2
const LOOK_PITCH = 0.7

const follow = (value: number, target: number, rate: number, dt: number) => target + (value - target) * Math.exp(-rate * dt)
const within = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))

export class MarkMotion {
  readonly turns = [0, 0, 0]
  /** The side it looks to, radians, and how far: 1 is the logo, 0 straight ahead. */
  towards = 0
  aside = 1
  shut = 0
  syllable = 0
  light = 0
  /** Turned as a whole, radians, and leaning towards the visitor, metres. */
  yaw = 0
  pitch = 0
  lean = 0
  private readonly random = seededRandom(24)
  private readonly phases = [0.2, 0.55, 0.9]
  private readonly speeds = [0, 0, 0]
  private lastFlow = Number.NaN
  private blinkIn = 2.4
  private blink = 0

  /** Moves on by `dt` seconds. `visitor` is where the visitor's eyes are, seen from the mark. */
  step(uniforms: OrbUniforms, visitor: THREE.Vector3, dt: number): void {
    const flow = uniforms.uFlow.value
    // The flow starts again from 0 once in a couple of hours.
    const flowed = Math.max(0, flow - (Number.isNaN(this.lastFlow) ? flow : this.lastFlow))
    this.lastFlow = flow
    const think = uniforms.uThink.value
    const listen = uniforms.uListen.value
    const speak = uniforms.uSpeak.value
    const rest = Math.max(0, 1 - think - listen - speak)
    this.turnRings(flowed, think, dt)

    const loud = speak * loudness(uniforms.uWave.value.image.data as Uint8Array)
    this.syllable = follow(this.syllable, loud, loud > this.syllable ? 45 : 11, dt)

    this.blinkIn -= flowed
    if (this.blinkIn <= 0) {
      this.blinkIn = 2 + 2 * this.random()
      if (think + speak < 0.3) this.blink = 1
    }
    this.blink = Math.max(0, this.blink - dt * 3.2)

    const poke = uniforms.uPoke.value
    const breath = (1 - speak) * within((uniforms.uScale.value - 1) / 0.03, 1)
    const wide = 0.8 * listen + 0.1 * speak + 0.75 * this.syllable + 0.07 * breath
    const close = Math.max(4 * this.blink * (1 - this.blink), 4 * poke * (1 - poke), 0.42 * think)
    this.shut = close - (1 - close) * wide
    this.towards = think * (0.7 + 0.35 * Math.sin(flow * 0.31))
    this.aside = rest + 0.9 * think + 0.12 * speak
    this.light = 0.55 * rest + 1.1 * listen + 0.3 * think + 0.35 * speak + 1.5 * this.syllable + 0.8 * poke + 0.12 * breath

    const attention = listen + 0.6 * speak
    const yaw = within(Math.atan2(visitor.x, visitor.z), LOOK_YAW)
    const pitch = -within(Math.atan2(visitor.y, Math.hypot(visitor.x, visitor.z)), LOOK_PITCH)
    // Turned further the other way, the back of the funnel would show beside the rim, and the logo has nothing there.
    const sway = (1 - listen) * (0.04 + 0.05 * Math.sin(flow * 0.6))
    this.yaw = follow(this.yaw, attention * yaw + sway, 5, dt)
    this.pitch = follow(this.pitch, attention * pitch + (1 - listen) * 0.06 * Math.sin(flow * 0.43 + 1), 5, dt)
    this.lean = 0.02 * listen
  }

  private turnRings(flowed: number, think: number, dt: number): void {
    for (let ring = 0; ring < MARK_RINGS; ring++) {
      this.phases[ring] += flowed * LOCK_SPEEDS[ring] * (LOCK_IDLE + (1 - LOCK_IDLE) * think)
      const target = Math.floor(this.phases[ring]) * TILE_TURN
      // Two half steps keep the spring steady at a low frame rate.
      for (let half = 0; half < 2; half++) {
        const h = Math.min(dt, 0.05) / 2
        this.speeds[ring] += h * (LOCK_STIFFNESS * (target - this.turns[ring]) - LOCK_DAMPING * this.speeds[ring])
        this.turns[ring] += h * this.speeds[ring]
      }
    }
  }
}
