import type { MouthShape } from '../orbMouth'

/**
 * What the Hologram does with her head, her eyes and her face. Pure: HologramBody hands the pose to the shaders.
 */
export interface FaceInput {
  listen: number
  think: number
  speak: number
  poke: number
  voice: number
  mouth: MouthShape
  /** The shell's flow phase, which runs slower for a visitor who wants less motion. */
  flow: number
  /** Where the viewer is, seen from between her eyes: radians to her left, and up. */
  viewerYaw: number
  viewerPitch: number
}

export interface FacePose {
  /** Turn of the head, radians: to her left, up, and tilted to her left shoulder. */
  yaw: number
  pitch: number
  roll: number
  /** How far she leans to the viewer, metres. */
  lean: number
  /** Where the eyes look, radians, seen from the head. */
  eyeYaw: number
  eyePitch: number
  blink: number
  brows: number
  smile: number
  open: number
  wide: number
  round: number
}

/** One blink, or two quick ones, in each stretch of this many seconds. */
const BLINK_EVERY = 4.2
const LIDS_CLOSE = 0.07
const LIDS_OPEN = 0.17
const DOUBLE_BLINK = 0.2

const chance = (slot: number, salt: number): number => {
  const x = Math.sin(slot * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}

const lids = (since: number): number => {
  if (since <= 0 || since >= LIDS_CLOSE + LIDS_OPEN) return 0
  return since < LIDS_CLOSE ? since / LIDS_CLOSE : 1 - (since - LIDS_CLOSE) / LIDS_OPEN
}

/** How far her eyes are shut at a moment, 0..1. The same moments on every load, but no rhythm one would notice. */
export function blinkAt(seconds: number): number {
  const slot = Math.floor(seconds / BLINK_EVERY)
  const since = seconds - slot * BLINK_EVERY - 0.2 - (BLINK_EVERY - 1) * chance(slot, 1)
  const again = chance(slot, 2) < DOUBLE_BLINK ? lids(since - 0.3) : 0
  return Math.max(lids(since), again)
}

const clamp = (value: number, most: number): number => Math.min(most, Math.max(-most, value))
const follow = (value: number, target: number, rate: number, dt: number): number =>
  value + (target - value) * (1 - Math.exp(-rate * dt))

/** How far the neck and the eyes turn, radians. */
const NECK = 0.6
const EYES = 0.42

export class HologramFace {
  private seconds = 0
  private touched = 0
  private readonly pose: FacePose = {
    yaw: 0, pitch: 0, roll: 0, lean: 0, eyeYaw: 0, eyePitch: 0, blink: 0, brows: 0, smile: 0, open: 0, wide: 0, round: 0
  }

  /** The pose is reused, so read it before the next step. */
  step(input: FaceInput, dt: number): FacePose {
    const { listen, think, speak, flow, voice } = input
    const pose = this.pose
    this.seconds += dt
    this.touched = Math.max(input.poke, this.touched * Math.exp(-1.1 * dt))

    // She faces the viewer, and looks up and away while she thinks. The small sway keeps her alive.
    const away = Math.sin(flow * 0.9) > 0 ? 1 : 0.55
    const yaw = 0.8 * input.viewerYaw + 0.035 * Math.sin(flow * 1.3) + 0.2 * think
    const pitch = 0.7 * input.viewerPitch + 0.02 * Math.sin(flow * 1.7 + 1) + 0.1 * think - 0.05 * speak * voice
    pose.yaw = follow(pose.yaw, clamp(yaw, NECK), 3.5, dt)
    pose.pitch = follow(pose.pitch, clamp(pitch, 0.4), 5, dt)
    pose.roll = follow(pose.roll, 0.1 * listen - 0.05 * think + 0.02 * Math.sin(flow * 0.8), 3.5, dt)
    pose.lean = follow(pose.lean, 0.022 * listen - 0.012 * think - 0.02 * input.poke, 5, dt)
    pose.eyeYaw = follow(pose.eyeYaw, clamp(input.viewerYaw - pose.yaw + 0.34 * think * away, EYES), 16, dt)
    pose.eyePitch = follow(pose.eyePitch, clamp(input.viewerPitch - pose.pitch + 0.3 * think, EYES), 16, dt)

    pose.blink = blinkAt(this.seconds)
    pose.brows = follow(pose.brows, 0.1 + 0.4 * listen + 0.25 * think + 0.35 * speak * voice + 0.4 * this.touched, 6, dt)
    pose.smile = follow(pose.smile, 0.3 + 0.15 * listen - 0.2 * think - 0.1 * speak + 0.6 * this.touched, 5, dt)

    const lips = (now: number, target: number) => follow(now, target, target > now ? 30 : 16, dt)
    pose.open = lips(pose.open, input.mouth.open)
    pose.wide = lips(pose.wide, input.mouth.wide)
    pose.round = lips(pose.round, input.mouth.round)
    return pose
  }
}
