/** The test from start to end, and what it reports. */
import { AvatarState } from '@ci-avatar/core'
import { describeDevice, hasWebGL2, powerSaving, type Device } from './device'
import { keepsUp, mostBehind, rateToReach, wasHeldUp } from './frames'
import { BENCH_AVATARS, settingName, settingsFor, type Setting } from './plan'
import { appSetting } from './settings'
import { needGraphics, Stage, type Drawing, type Load, type Watched } from './stage'
import { findLimit, sharpest, type Limit } from './verdict'
import { setSpeaking } from './voice'

/** When this page was built (vite.bench.config.ts), to tell one version from another in a picture of the screen. */
declare const __BENCH_BUILD__: string

/** How long each setting is watched, at rest and again while speaking. */
const WATCH_MS = 700
/** How long an avatar is in the picture before that. */
const START_MS = 2000
/** How long a number of drawings is watched while looking for the limit. */
const LIMIT_MS = 400
/** More drawings in a frame than this tell nothing new. */
const MOST_DRAWINGS = 64

export interface Measured extends Setting {
  held: boolean
  size: [width: number, height: number]
  /** Milliseconds of one drawing while the chip does nothing else. */
  drawing: number
  rest: Watched
  speaking: Watched
}

export interface AvatarLimit extends Limit, Setting {
  /** What was too slow when the rate dropped: the processor, if JavaScript alone filled the frame. */
  by?: 'processor' | 'graphics'
  /** Milliseconds of JavaScript in that frame, and of the graphics chip for each drawing. */
  script?: number
  gpu?: number
}

export interface AvatarReport {
  kind: string
  name: string
  load?: Load
  /** What one drawing of the scene consists of, with and without its shadows. */
  scene?: Record<'shadows' | 'plain', Omit<Drawing, 'ms'>>
  /** Its first seconds, speaking, at the easiest setting. What is only done once can hold up frames there. */
  start?: Watched
  settings: Measured[]
  /** How many times over the scene could be drawn, at the sharpest setting that kept up. */
  limit?: AvatarLimit
  error?: string
}

export interface Report {
  test: 'companion-avatar-device-test'
  version: 1
  build: string
  when: string
  /** False until the last avatar is done. A page that the browser closed leaves a report like that behind. */
  finished: boolean
  /** What was going on when the report was last saved. */
  at: string
  seconds: number
  userAgent: string
  /** Frames a second with nothing to draw, and what a setting has to reach to count as keeping up. */
  idleRate?: number
  rate?: number
  powerSaving?: ReturnType<typeof powerSaving>
  device?: Device
  /** What the app starts with on this device. */
  app?: Setting
  avatars: AvatarReport[]
  /** The limit of the first avatar again, with the app's buttons, captions and chat over the scene. */
  interface?: AvatarLimit
  error?: string
}

export interface Progress {
  /** 0..1 */
  done: number
  text: string
}

interface Test {
  stage: Stage
  rate: number
  settings: Setting[]
  tell: (text: string) => void
  /** How often a measurement that was held up may still be repeated. The test has to come to an end. */
  repeats: number
}

const steady = (seen: Watched, rate: number): boolean => keepsUp(seen) && seen.behind <= mostBehind(rate)

/** Shows or hides everything the app puts over the scene. */
const showInterface = (shown: boolean): void => {
  document.documentElement.dataset.bench = shown ? 'app' : 'scene'
}

const say = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** Runs the test. `onProgress` is called first, and shows the app; `save` keeps the report as far as it has come. */
export const runTest = async (
  onProgress: (progress: Progress) => void,
  save: (report: Report) => void
): Promise<Report> => {
  const began = performance.now()
  const report: Report = {
    test: 'companion-avatar-device-test',
    version: 1,
    build: __BENCH_BUILD__,
    when: new Date().toISOString(),
    finished: false,
    at: '',
    seconds: 0,
    userAgent: navigator.userAgent,
    avatars: []
  }
  let steps = 1
  let step = 0
  const tell = (text: string) => {
    report.at = text
    report.seconds = Math.round((performance.now() - began) / 1000)
    save(report)
    onProgress({ done: step++ / steps, text })
  }

  try {
    showInterface(false)
    AvatarState.set((state) => ({ ...state, selectedModel: BENCH_AVATARS[0].source, failedModel: null }))
    tell('Opening the app')
    if (!hasWebGL2()) throw new Error('this browser has no WebGL 2')
    const { stage, load } = await Stage.open()
    report.app = appSetting()
    report.device = await describeDevice(stage.context)
    const { page, ratio } = report.device.screen
    const settings = settingsFor(ratio, page[0], page[1])
    steps = 3 + BENCH_AVATARS.length * (settings.length + 3)

    tell('Finding the rate of the screen')
    report.idleRate = await stage.idleRate()
    const rate = (report.rate = rateToReach(report.idleRate))
    report.powerSaving = powerSaving(rate)
    const test: Test = { stage, rate, settings, tell, repeats: 10 }

    for (const { kind, name, source } of BENCH_AVATARS) {
      const avatar: AvatarReport = { kind, name, settings: [] }
      const first = report.avatars.push(avatar) === 1
      try {
        tell(`${name}: loading`)
        avatar.load = first ? load : await stage.show(source)
        await measureAvatar(test, avatar)
        const best = sharpest(avatar.settings)
        if (first && best) {
          tell(`${name}: the app's buttons and chat`)
          showInterface(true)
          report.interface = await limitOf(test, best, avatar.limit!.factor)
        }
      } catch (error) {
        avatar.error = say(error)
      } finally {
        showInterface(false)
        setSpeaking(false)
        stage.putAsideAway()
      }
      needGraphics()
    }
  } catch (error) {
    report.error = `${report.at}: ${say(error)}`
  }
  report.finished = true
  report.seconds = Math.round((performance.now() - began) / 1000)
  save(report)
  return report
}

const measureAvatar = async (test: Test, avatar: AvatarReport): Promise<void> => {
  const { stage, rate, settings, tell } = test
  const partsOf = async (setting: Setting) => {
    await stage.use(setting)
    const { calls, triangles, points } = stage.drawing()
    return { calls, triangles, points }
  }
  // What is only done once, for the avatar and for its shadows, comes before the settings. Otherwise the first would pay for it.
  tell(`${avatar.name}: first seconds`)
  const { ratio } = settings[0]
  avatar.scene = { shadows: await partsOf({ ratio, shadows: true }), plain: await partsOf({ ratio, shadows: false }) }
  setSpeaking(true)
  avatar.start = await stage.watch(START_MS, rate, 0)

  for (const setting of settings) {
    tell(`${avatar.name}, ${settingName(setting)}`)
    await stage.use(setting)
    let drawing = stage.drawing().ms
    const watch = async (speaking: boolean) => {
      setSpeaking(speaking)
      const seen = await stage.watch(WATCH_MS, rate)
      if (wasHeldUp(drawing, seen)) drawing = Math.min(drawing, stage.drawing().ms)
      // A chip that needs half the time and still misses was held up by something else, so it gets another go.
      if (steady(seen, rate) || drawing > 500 / rate || test.repeats === 0) return seen
      test.repeats--
      const again = await stage.watch(WATCH_MS, rate)
      return steady(again, rate) || again.missed < seen.missed ? again : seen
    }
    const [rest, speaking] = [await watch(false), await watch(true)]
    avatar.settings.push({ ...setting, held: steady(rest, rate) && steady(speaking, rate), size: stage.size, drawing, rest, speaking })
  }

  tell(`${avatar.name}: looking for the limit`)
  const best = sharpest(avatar.settings)
  if (best) avatar.limit = await limitOf(test, best, 1000 / rate / best.drawing)
}

const limitOf = async ({ stage, rate }: Test, { ratio, shadows }: Setting, guess: number): Promise<AvatarLimit> => {
  await stage.use({ ratio, shadows })
  setSpeaking(true)
  let over: Watched | undefined
  const limit = await findLimit(guess, MOST_DRAWINGS, async (drawings) => {
    stage.extra = drawings - 1
    const seen = await stage.watch(LIMIT_MS, rate)
    if (steady(seen, rate)) return { held: true, share: 1 }
    over = seen
    return { held: false, share: Math.min(1, seen.rate / rate) }
  })
  stage.putAsideAway()
  if (!over) return { ratio, shadows, ...limit }
  return { ratio, shadows, ...limit, by: over.script * rate > 800 ? 'processor' : 'graphics', script: over.script, gpu: over.gpu }
}
