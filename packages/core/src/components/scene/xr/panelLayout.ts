/** Where everything on the headset's panel is. Lengths are millimetres, from the panel's top left corner. */

export const panel = { width: 320, height: 232 }
/** What is left of it while it is put away. */
export const tab = { width: 84, height: 30 }

/** Smaller than this and a target cannot be hit from an arm's length away. */
export const smallest = 22

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** How a button is drawn: the first to press, one that is listening, one that ends things, a tab, or any. */
export type Look = 'main' | 'live' | 'stop' | 'tab' | 'plain'

export interface PanelButton extends Box {
  id: string
  label: string
  look: Look
  /** The tab that is open. */
  on?: boolean
  /** Shown in its place, but with nothing to do now. */
  off?: boolean
}

export interface Choice {
  id: string
  label: string
}

export type Tab = 'walk' | 'show' | 'gestures' | 'adjust'
export const titles: Record<Tab, string> = {
  walk: 'Walk',
  show: 'Show me',
  gestures: 'Gestures',
  adjust: 'Adjust'
}
/** What the last tab has. The others have what the avatar can be asked for. */
export const adjustments: readonly Choice[] = [
  { id: 'smaller', label: 'Smaller' },
  { id: 'life', label: 'Life size' },
  { id: 'bigger', label: 'Bigger' },
  { id: 'turn-left', label: 'Turn left' },
  { id: 'turn-right', label: 'Turn right' }
]
/** One more there, for an avatar in the visitor's own room. */
export const another: Choice = { id: 'place', label: 'Choose a place' }

/** What the panel has to show. */
export interface PanelView {
  /** The talk button, when there is a voice to talk to, and whether it is listening now. */
  talk?: { label: string; live: boolean }
  /** Whether there is anything to stop. */
  busy: boolean
  /** Whether an order that was cut short waits for a word. */
  waiting: boolean
  tabs: readonly Choice[]
  tab: string
  commands: readonly Choice[]
  page: number
  /** Set while a place for the avatar is being chosen. All there is to do then is to keep the `old` one. */
  choosing?: { old: boolean }
}

const pad = 8
const gap = 4
const inner = panel.width - 2 * pad
const rows = { text: 8, talk: 38, tabs: 74, grid: 103, foot: 198 }
const cell = { w: (inner - 2 * gap) / 3, h: 27 }
const cells = 9

/** The line that says what the avatar is doing. */
export const statusBox: Box = { x: pad + 6, y: rows.text, w: inner - 72, h: 26 }
/** What to do about a place for the avatar, in larger letters, where the commands would be. */
export const hintBox: Box = { x: pad + 6, y: rows.talk + 6, w: inner - 12, h: rows.foot - rows.talk - 18 }

/** How many pages of buttons a tab has. The last place on each goes to the button that turns the page. */
export const pagesOf = (count: number) => (count <= cells ? 1 : Math.ceil(count / (cells - 1)))

/** Buttons that share a row evenly. */
const spread = <T extends Choice>(choices: readonly T[], y: number, h: number): (T & Box)[] => {
  const w = (inner - gap * (choices.length - 1)) / choices.length
  return choices.map((choice, i) => ({ ...choice, x: pad + i * (w + gap), y, w, h }))
}

/** Every button, in its place. What is always there never moves, so a hand can learn where it is. */
export function layoutPanel({
  talk,
  busy,
  waiting,
  tabs,
  tab: open,
  commands,
  page,
  choosing
}: PanelView): PanelButton[] {
  const corner = { y: rows.foot, w: cell.w, h: 26, look: 'plain' as const }
  const hide = { id: 'hide', label: 'Hide', ...corner, x: panel.width - pad - 58, y: rows.text, w: 58 }
  const leave = { id: 'leave', label: 'Leave', ...corner, x: panel.width - pad - cell.w }
  if (choosing) {
    const keep = { id: 'keep', label: 'Keep the old place', ...corner, x: pad, w: inner - cell.w - gap }
    return choosing.old ? [hide, keep, leave] : [hide, leave]
  }

  const second: Choice & { look: Look } = waiting
    ? { id: 'carry-on', label: 'Keep going', look: 'main' }
    : { id: 'stop', label: 'Stop', look: 'stop' }
  // A question comes first, so there is one bright button at a time.
  const first: (Choice & { look: Look })[] = talk
    ? [{ id: 'talk', label: talk.label, look: talk.live ? 'live' : waiting ? 'plain' : 'main' }]
    : []

  const pages = pagesOf(commands.length)
  const now = page % pages
  const each = pages > 1 ? cells - 1 : cells
  const shown: Choice[] = commands.slice(now * each, (now + 1) * each)
  const grid = shown.map((choice, i) => ({ ...choice, at: i }))
  if (pages > 1) grid.push({ id: 'more', label: `More  ${now + 1} / ${pages}`, at: cells - 1 })

  return [
    hide,
    ...spread([...first, second], rows.talk, 30).map((button) => ({
      ...button,
      off: button.id === 'stop' && !busy
    })),
    ...spread(tabs, rows.tabs, 25).map((button) => ({
      ...button,
      look: 'tab' as const,
      on: button.id === open
    })),
    ...grid.map(({ at, ...choice }) => ({
      ...choice,
      look: 'plain' as const,
      x: pad + (at % 3) * (cell.w + gap),
      y: rows.grid + Math.floor(at / 3) * (cell.h + gap),
      ...cell
    })),
    { id: 'recenter', label: 'Recenter', ...corner, x: pad },
    leave
  ]
}

/** The one button of a panel that has been put away. */
export const closedPanel: readonly PanelButton[] = [
  { id: 'menu', label: 'Menu', look: 'plain', x: 0, y: 0, w: tab.width, h: tab.height }
]

/** What is under a point. The gaps belong to the nearest button, so a shaking ray does not fall between. */
export function buttonAt(buttons: readonly PanelButton[], x: number, y: number): PanelButton | undefined {
  const spare = gap / 2
  return buttons.find(
    (b) => !b.off && x >= b.x - spare && x <= b.x + b.w + spare && y >= b.y - spare && y <= b.y + b.h + spare
  )
}
