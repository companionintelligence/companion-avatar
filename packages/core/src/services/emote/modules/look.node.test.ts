import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { DEFAULT_FACE_LAYERS, FaceCompositor, VrmExpressionFaceRig } from '@ci-avatar/engine'
import type { VRM } from '@pixiv/three-vrm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defaultEmoteConfig } from '../configs/emoteConfig'
import {
  emoteUpdate,
  handleBargeIn,
  initializeEmoteState,
  setupEmoteStateForVRM,
  startPerformance
} from '../emoteService'
import { EMOTIONS, type EmoteState, type EmotionType } from '../emoteTypes'
import { AvatarOptions } from '../../../components/scene/avatar/AvatarOptions'
import retiredModels from '../../../components/scene/avatar/retiredModels.json'
import { publishLook } from './look'

const FRAME = 1 / 60
let now = 0

beforeEach(() => {
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => void vi.restoreAllMocks())

/** Runs the look for some seconds, and returns the largest change of any weight in one frame. No blink falls in it. */
function run(state: EmoteState, seconds: number, speaking = false): number {
  let jump = 0
  for (let left = seconds; left > 0; left -= FRAME) {
    now += FRAME * 1000
    state.blinkState.nextBlinkTime = Infinity
    const before = { ...state.targets }
    emoteUpdate(state, FRAME, defaultEmoteConfig, speaking)
    for (const name of new Set([...Object.keys(before), ...Object.keys(state.targets)]))
      jump = Math.max(jump, Math.abs((state.targets[name] ?? 0) - (before[name] ?? 0)))
  }
  return jump
}

const feel = (state: EmoteState, emotion: EmotionType) => startPerformance(state, { emotion, holdTime: 3000 })

/** The weights that count, of all that the face is asked for. */
const shown = (state: EmoteState) => Object.keys(state.targets).filter((name) => state.targets[name] > 0.15)

describe('a look', () => {
  it('comes on, changes and goes over a moment, never in one frame', () => {
    const state = initializeEmoteState()
    feel(state, 'sad')
    expect(run(state, 0.3)).toBeLessThan(0.2)
    expect(state.targets.mouthFrownLeft).toBeGreaterThan(0.7)
    feel(state, 'angry')
    expect(run(state, 0.3)).toBeLessThan(0.2)
    expect(state.targets.browDownLeft).toBeGreaterThan(0.5)
    expect(state.targets.eyeSquintLeft).toBeLessThan(0.1)
    handleBargeIn(state)
    expect(run(state, 0.4)).toBeLessThan(0.2)
    expect(shown(state)).toEqual([])
  })

  it('comes on whole before it fades, also when nobody says how long it should stay', () => {
    const state = initializeEmoteState()
    startPerformance(state, { emotion: 'happy' })
    let most = 0
    for (let frame = 0; frame < 60; frame++) {
      run(state, FRAME)
      most = Math.max(most, state.targets.mouthSmile)
    }
    expect(most).toBeGreaterThan(0.55)
    run(state, 2)
    expect(shown(state)).toEqual([])
  })

  it('leaves the face as it was', () => {
    const state = initializeEmoteState()
    run(state, 1)
    const before = { ...state.targets }
    for (const emotion of EMOTIONS) {
      feel(state, emotion)
      run(state, 1)
    }
    run(state, 6)
    // Long enough for anything that comes and goes by itself to show.
    for (let second = 0; second < 20; second++) {
      expect(run(state, 1)).toBe(0)
      expect(state.targets).toEqual(before)
    }
  })
})

// What three-vrm calls the expressions of a VRM 0 file. The rest keep their names.
const VRM0_NAMES: Record<string, string> = {
  a: 'aa',
  i: 'ih',
  u: 'ou',
  e: 'ee',
  o: 'oh',
  joy: 'happy',
  sorrow: 'sad',
  fun: 'relaxed',
  blink_l: 'blinkLeft',
  blink_r: 'blinkRight'
}

type Group = { presetName: string; name: string; binds?: unknown[] }
type Expressions = Record<string, { morphTargetBinds?: unknown[] }>
interface Vrm {
  VRM?: { blendShapeMaster: { blendShapeGroups: Group[] } }
  VRMC_vrm?: { expressions?: { preset?: Expressions; custom?: Expressions } }
}

/** The expressions of an avatar's file by name, and how many shapes of its meshes each one moves. */
function expressionsOf(url: string): Record<string, number> {
  const file = readFileSync(fileURLToPath(new URL(`../../../../../..${url}`, import.meta.url)))
  const header = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
  const { VRM, VRMC_vrm } = header.extensions as Vrm
  const moves: Record<string, number> = {}
  for (const { presetName, name, binds = [] } of VRM?.blendShapeMaster.blendShapeGroups ?? [])
    moves[presetName === 'unknown' ? name : (VRM0_NAMES[presetName] ?? presetName)] = binds.length
  const { preset, custom } = VRMC_vrm?.expressions ?? {}
  for (const [name, { morphTargetBinds = [] }] of Object.entries({ ...preset, ...custom }))
    moves[name] = morphTargetBinds.length
  return moves
}

const VOWELS = ['aa', 'ih', 'ou', 'ee', 'oh']
const expressionCase = (url: string) => [url, expressionsOf(url)] as const

// Aria uses individual ARKit shapes. Every other packaged VRM must supply whole expressions.
const DRAWN = Object.values(AvatarOptions)
  .filter((url) => url.endsWith('.vrm') && url !== AvatarOptions.Aria)
  .map(expressionCase)

// Keep testing the four retired expression rigs as custom imports, without shipping the models.
const IMPORTS = retiredModels.fixtures
  .filter((file) => file.endsWith('.vrm'))
  .map((file) => expressionCase('/assets/' + file))
  .filter(([, moves]) => moves.happy > 0 && !('jawOpen' in moves))

function vrmWith(names: string[]): VRM {
  const expressionMap = Object.fromEntries(names.map((name) => [name, {}]))
  return { expressionManager: { expressionMap } } as unknown as VRM
}

describe('a head that brings whole faces of its own', () => {
  it('covers every illustrated avatar and the original custom-import fixtures', () => {
    expect(DRAWN.map(([url]) => url)).toEqual(
      expect.arrayContaining([AvatarOptions.Rowan, AvatarOptions.Finn, AvatarOptions.Lena])
    )
    expect(IMPORTS.length).toBeGreaterThanOrEqual(4)
    for (const [url, moves] of DRAWN) {
      expect(moves.happy, url).toBeGreaterThan(0)
      expect(moves, url).not.toHaveProperty('jawOpen')
    }
  })

  it.each([...DRAWN, ...IMPORTS])('%s shows every feeling with them', (_url, moves) => {
    const vrm = vrmWith(Object.keys(moves))
    for (const emotion of EMOTIONS) {
      const state = initializeEmoteState()
      setupEmoteStateForVRM(state, vrm)
      feel(state, emotion)
      run(state, 1)
      const weights: Record<string, number> = {}
      const rig = new VrmExpressionFaceRig({
        expressionMap: vrm.expressionManager!.expressionMap,
        setValue: (name, value) => (weights[name] = value)
      })
      const compositor = new FaceCompositor(DEFAULT_FACE_LAYERS)
      expect(publishLook(compositor, rig, state.targets), 'names that reach nothing').toEqual([])
      compositor.applyTo(rig, FRAME)
      const face = Object.keys(weights).filter((name) => weights[name] > 0.3)
      const moving = face.filter((name) => moves[name] > 0)
      if (emotion === 'sleep') expect(face).toEqual(['blink'])
      else if (emotion !== 'neutral') expect(moving, emotion).not.toEqual([])
      const open = face.filter((name) => VOWELS.includes(name))
      expect(open, emotion).toEqual([])
    }
  })

  it('leaves half of them while it speaks, for the mouth in them is not the voice’s', () => {
    const state = initializeEmoteState()
    setupEmoteStateForVRM(state, vrmWith(['happy', 'relaxed', 'sad', 'aa']))
    feel(state, 'sad')
    run(state, 1)
    expect(state.targets.sad).toBeCloseTo(1, 2)
    expect(run(state, 1, true)).toBeLessThan(0.2)
    expect(state.targets.sad).toBeCloseTo(0.5, 2)
  })

  it('shows a mood in single shapes where it has no face for it, or has those shapes', () => {
    for (const names of ['happy sad aa', 'surprised jawOpen browInnerUp']) {
      const state = initializeEmoteState()
      setupEmoteStateForVRM(state, vrmWith(names.split(' ')))
      feel(state, 'alert')
      run(state, 1)
      expect(shown(state)).toEqual(['browInnerUp', 'eyeWideLeft', 'eyeWideRight'])
    }
  })
})
