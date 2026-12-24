import { describe, expect, test } from 'vitest'
import { Euler, Vector3 } from 'three'
import { distance, step } from '@ci-avatar/engine/walk'
import { commandsFor } from '../../../services/stage'
import { SCENES } from '../environment/scenes'
import {
  adjustments,
  another,
  buttonAt,
  closedPanel,
  hintBox,
  layoutPanel,
  pagesOf,
  panel,
  smallest,
  statusBox,
  titles,
  type Box,
  type PanelView
} from './panelLayout'
import { PanelPlace, covers, hangPanel, type Hanging, type Hung } from './panelPlace'
import { facingAvatar, type Stand } from './visitor'

const choices = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: 'c' + i, label: 'Command ' + i }))
const view: PanelView = {
  talk: { label: 'Talk to June', live: false },
  busy: true,
  waiting: false,
  tabs: choices(4).map(({ id, label }) => ({ id: 'tab-' + id, label })),
  tab: 'tab-c0',
  commands: choices(9),
  page: 0
}
const apart = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y

describe('the panel’s buttons', () => {
  test('are big enough, inside the panel and never on top of each other', () => {
    const problems: string[] = []
    for (const count of [0, 1, 9, 10, 14, 23])
      for (const talk of [undefined, view.talk])
        for (const waiting of [false, true]) {
          const buttons = layoutPanel({ ...view, talk, waiting, commands: choices(count) })
          buttons.forEach((button, i) => {
            const { x, y, w, h } = button
            if (Math.min(w, h) < smallest) problems.push(`${button.id} is ${w} by ${h}`)
            if (x < 0 || y < 0 || x + w > panel.width || y + h > panel.height)
              problems.push(`${button.id} leaves the panel`)
            for (const other of [statusBox, ...buttons.slice(i + 1)])
              if (!apart(button, other)) problems.push(`${button.id} is on top of something`)
          })
        }
    expect(problems).toEqual([])
    expect(closedPanel[0].h).toBeGreaterThanOrEqual(smallest)
  })

  test('leave room for a longer line while a place is being chosen, and always a way out', () => {
    for (const old of [false, true]) {
      const buttons = layoutPanel({ ...view, choosing: { old } })
      for (const button of buttons) expect(apart(hintBox, button)).toBe(true)
      expect(buttons.map(({ id }) => id)).toEqual(old ? ['hide', 'keep', 'leave'] : ['hide', 'leave'])
    }
  })

  test('give every command a page, and turn the pages round', () => {
    for (const count of [9, 10, 14, 17]) {
      const seen = new Set<string>()
      const pages = pagesOf(count)
      for (let page = 0; page < pages; page++)
        for (const { id } of layoutPanel({ ...view, commands: choices(count), page })) seen.add(id)
      for (const { id } of choices(count)) expect(seen).toContain(id)
      expect(seen.has('more')).toBe(pages > 1)
      expect(layoutPanel({ ...view, commands: choices(count), page: pages })).toEqual(
        layoutPanel({ ...view, commands: choices(count), page: 0 })
      )
    }
  })

  test('each have a name that no tab and no command shares, in every scene', () => {
    const bare = { ...view, tabs: [], commands: [] }
    const own = [
      ...closedPanel,
      ...layoutPanel({ ...bare, commands: choices(10), page: 1 }).filter(({ id }) => id === 'more'),
      ...layoutPanel(bare),
      ...layoutPanel({ ...bare, waiting: true }).filter(({ id }) => id === 'carry-on'),
      ...layoutPanel({ ...bare, choosing: { old: true } }).filter(({ id }) => id === 'keep')
    ].map(({ id }) => id)
    const fixed = [...own, ...Object.keys(titles), ...[...adjustments, another].map(({ id }) => id)]
    expect(new Set(fixed).size).toBe(fixed.length)
    for (const { stage } of SCENES)
      for (const on of [false, true]) {
        const using = on ? stage.things.map(({ id }) => id) : []
        const status = { seated: on, following: on, away: on, paused: on, using }
        const { walk, show, gestures } = commandsFor(stage, status)
        const asked = [...walk, ...show, ...gestures].map(({ id }) => id)
        expect(asked.filter((id) => fixed.includes(id))).toEqual([])
      }
  })

  test('that are always there never move', () => {
    const placeOf = (id: string, change: Partial<PanelView>) => {
      const { x, y, w, h } = layoutPanel({ ...view, ...change }).find((button) => button.id === id)!
      return { x, y, w, h }
    }
    for (const id of ['hide', 'talk', 'recenter', 'leave'])
      for (const change of [{ commands: choices(20) }, { waiting: true }, { busy: false }, { tab: 'tab-c2' }])
        expect(placeOf(id, change)).toEqual(placeOf(id, {}))
    for (const id of ['hide', 'leave'])
      expect(placeOf(id, { choosing: { old: true } })).toEqual(placeOf(id, {}))
    // The way on after a loss is where Stop was.
    expect(placeOf('carry-on', { waiting: true })).toEqual(placeOf('stop', {}))
  })

  test('shine one at a time: the question that waits, or else the way to talk', () => {
    const bright = (change: Partial<PanelView>) =>
      layoutPanel({ ...view, ...change })
        .filter(({ look }) => look === 'main')
        .map(({ id }) => id)
    expect(bright({})).toEqual(['talk'])
    expect(bright({ waiting: true })).toEqual(['carry-on'])
  })

  test('are found by a point, with the gaps between them, and not when there is nothing to do', () => {
    const buttons = layoutPanel(view)
    for (const { id, x, y, w, h } of buttons) {
      expect(buttonAt(buttons, x + w / 2, y + h / 2)?.id).toBe(id)
      expect(buttonAt(buttons, x + 1, y + 1)?.id).toBe(id)
    }
    const [first, second] = buttons.filter(({ id }) => id.startsWith('c'))
    expect(buttonAt(buttons, (first.x + first.w + second.x) / 2 - 0.1, first.y + 5)?.id).toBe(first.id)
    const quiet = layoutPanel({ ...view, busy: false })
    const stop = quiet.find(({ id }) => id === 'stop')!
    expect(buttonAt(quiet, stop.x + 10, stop.y + 10)).toBeUndefined()
    expect(buttonAt(buttons, statusBox.x + 5, statusBox.y + 5)).toBeUndefined()
  })
})

describe('where the panel hangs', () => {
  const eyes: Stand = { x: 0.2, y: 1.62, z: 0.4, yaw: Math.PI }
  /** The smallest angle at the eyes between a face and any part of the panel, less half the face’s width. */
  const clearOf = (from: Stand, hung: Hung, face: Vector3) => {
    const eye = new Vector3(from.x, from.y, from.z)
    const sight = face.clone().sub(eye)
    const turn = new Euler(-hung.tilt, hung.yaw, 0, 'YXZ')
    let least = Infinity
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        const corner = new Vector3((panel.width / 2000) * (i / 4), (panel.height / 2000) * (j / 4), 0)
        const point = corner.applyEuler(turn).add(new Vector3(hung.x, hung.y, hung.z))
        least = Math.min(least, point.sub(eye).angleTo(sight))
      }
    return least - Math.atan2(0.13, sight.length())
  }

  test('is about 0.7 m away, low, tilted to the eyes, and off to one side', () => {
    const hung = hangPanel(eyes)
    expect(Math.hypot(hung.x - eyes.x, hung.y - eyes.y, hung.z - eyes.z)).toBeCloseTo(0.7, 1)
    expect(hung.y).toBeLessThan(eyes.y - 0.3)
    const normal = new Vector3(0, 0, 1).applyEuler(new Euler(-hung.tilt, hung.yaw, 0, 'YXZ'))
    const back = new Vector3(eyes.x - hung.x, eyes.y - hung.y, eyes.z - hung.z).normalize()
    expect(normal.angleTo(back)).toBeLessThan(0.01)
    // Looking down -Z, the left hand is toward -X.
    expect(hung.x).toBeLessThan(eyes.x - 0.2)
  })

  test('leaves the right hand free to point at the things in a scene, where a visit to it begins', () => {
    const things = SCENES.flatMap(({ stage }) => stage.things.map((thing) => ({ stage, thing })))
    const hidden = things.filter(({ stage, thing }) => {
      const eyes = { ...facingAvatar(stage.start, stage.floor), y: 1.6 }
      const hand = { ...step(step(eyes, eyes.yaw, 0.25), eyes.yaw - Math.PI / 2, 0.2), y: 1.2, yaw: eyes.yaw }
      const [x, y, z] = thing.at
      return covers(hangPanel(eyes, stage.start), hand, { x, y, z })
    })
    expect(things.length).toBeGreaterThan(30)
    expect(hidden.length).toBeLessThan(3)
  })

  test('never covers the avatar’s face, wherever that is in view and however tall', () => {
    let least = Infinity
    for (let angle = -1; angle <= 1; angle += 0.1)
      for (const away of [0.9, 1.4, 1.8, 3, 5])
        for (const height of [0.75, 1.1, 1.6, 1.9]) {
          const avatar = step(eyes, eyes.yaw + angle, away)
          const face = new Vector3(avatar.x, height, avatar.z)
          const hung = hangPanel(eyes, avatar)
          least = Math.min(least, clearOf(eyes, hung, face))
        }
    expect(least).toBeGreaterThan(0)
  })

  test('knows when an avatar who has walked round is behind it', () => {
    const hung = hangPanel(eyes)
    let [hidden, seen] = [0, 0]
    for (let angle = -1; angle <= 1.4; angle += 0.05)
      for (const away of [0.6, 1.2, 2.5])
        for (const height of [0.4, 0.8, 1.1, 1.6]) {
          const spot = step(eyes, eyes.yaw + angle, away)
          const face = new Vector3(spot.x, height, spot.z)
          const clear = clearOf(eyes, hung, face)
          // Within a finger's breadth of its edge either answer will do.
          if (Math.abs(clear) < 0.03) continue
          expect(covers(hung, eyes, face)).toBe(clear < 0)
          if (clear < 0) hidden++
          else seen++
        }
    expect(hidden).toBeGreaterThan(20)
    expect(seen).toBeGreaterThan(100)
  })

  test('comes nearer rather than hang in a wall', () => {
    const hung = hangPanel(eyes, undefined, ({ z }) => z > eyes.z - 0.42)
    expect(hung.z).toBeGreaterThan(eyes.z - 0.42)
  })

  const settle = (
    place: PanelPlace,
    eyes: Stand,
    seconds: number,
    how: Partial<Hanging> = {},
    wanted = hangPanel(eyes)
  ) => {
    let hung = wanted
    for (let t = 0; t < seconds; t += 1 / 72)
      hung = place.update(1 / 72, eyes, wanted, { used: false, calm: false, ...how })
    return hung
  }

  test('stays put while the visitor looks at it, or leans about', () => {
    const place = new PanelPlace()
    const first = settle(place, eyes, 1)
    for (const lean of [
      { yaw: eyes.yaw - 0.7 },
      { yaw: eyes.yaw + 0.8 },
      { x: eyes.x + 0.25 },
      { y: eyes.y - 0.2 }
    ])
      expect(settle(place, { ...eyes, ...lean }, 3)).toEqual(first)
  })

  test('follows once they have turned or walked off, after a moment', () => {
    for (const gone of [{ yaw: eyes.yaw + 1.6 }, { x: eyes.x + 1.2 }, { y: eyes.y - 0.5 }]) {
      const place = new PanelPlace()
      const first = settle(place, eyes, 1)
      const there = { ...eyes, ...gone }
      expect(settle(place, there, 0.2)).toEqual(first)
      const hung = settle(place, there, 2)
      expect(hung.x).toBeCloseTo(hangPanel(there).x, 1)
      expect(hung.z).toBeCloseTo(hangPanel(there).z, 1)
      expect(hung.y).toBeCloseTo(hangPanel(there).y, 1)
    }
  })

  test('does not slip away from a hand that is on it, unless the visitor leaves it behind', () => {
    const place = new PanelPlace()
    const first = settle(place, eyes, 1)
    expect(settle(place, { ...eyes, yaw: eyes.yaw + 1.6 }, 3, { used: true })).toEqual(first)
    expect(settle(place, { ...eyes, x: eyes.x + 3 }, 3, { used: true })).not.toEqual(first)
  })

  test('goes on its way across a hand, but waits for one that holds a button down', () => {
    const there = { ...eyes, yaw: eyes.yaw + 1.6 }
    const setOut = () => {
      const place = new PanelPlace()
      settle(place, eyes, 1)
      const halfway = settle(place, there, 0.45)
      expect(distance(halfway, hangPanel(there))).toBeGreaterThan(0.1)
      return { place, halfway }
    }
    const crossed = setOut()
    expect(distance(settle(crossed.place, there, 2, { used: true }), hangPanel(there))).toBeLessThan(0.02)
    const { place, halfway } = setOut()
    expect(settle(place, there, 1, { used: true, held: true })).toEqual(halfway)
    expect(distance(settle(place, there, 2), hangPanel(there))).toBeLessThan(0.02)
  })

  test('comes out of a wall that a stick has brought the visitor up to', () => {
    // The visitor is as they were, and the wall is where the panel hangs.
    const place = new PanelPlace()
    const first = settle(place, eyes, 1)
    const open = ({ z }: { z: number }) => z > eyes.z - 0.42
    expect(open(first)).toBe(false)
    const nearer = hangPanel(eyes, undefined, open)
    expect(distance(settle(place, eyes, 2, { open }, nearer), nearer)).toBeLessThan(0.02)
    // With no better place to go to it stays.
    const cornered = new PanelPlace()
    settle(cornered, eyes, 1)
    expect(settle(cornered, eyes, 2, { open: () => false }, nearer)).toEqual(first)
  })

  test('gets out of the way of the avatar’s face, though the visitor has not stirred', () => {
    const place = new PanelPlace()
    const first = settle(place, eyes, 1)
    const beside = { ...step(eyes, eyes.yaw + 0.55, 1.2), y: 0.8 }
    const other = hangPanel(eyes, beside)
    expect(settle(place, eyes, 1, { face: { ...beside, y: 1.6 } }, other)).toEqual(first)
    expect(settle(place, eyes, 2, { face: beside }, other).x).toBeCloseTo(other.x, 1)
  })

  test('jumps in one frame when less motion is asked for', () => {
    const place = new PanelPlace()
    settle(place, eyes, 1, { calm: true })
    const there = { ...eyes, x: eyes.x + 1.2 }
    const seen = new Set<number>()
    for (let t = 0; t < 1; t += 1 / 72)
      seen.add(place.update(1 / 72, there, hangPanel(there), { used: false, calm: true }).x)
    expect(seen.size).toBe(2)
  })
})
