import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { keepPageVisible } from './keepPageVisible'

/** What can be seen of a page of 402 by 874, and the window it is laid out for. */
const view = Object.assign(new EventTarget(), { width: 402, height: 874, offsetTop: 0, scale: 1 })
const root = document.documentElement
let page: HTMLElement
let stop: () => void
let finger: boolean

const lay = (width: number, height: number) =>
  Object.defineProperties(root, {
    clientWidth: { configurable: true, value: width },
    clientHeight: { configurable: true, value: height }
  })
const see = (seen: Partial<typeof view>, event = 'resize') => {
  Object.assign(view, seen)
  view.dispatchEvent(new Event(event))
}
const field = (html: string) => {
  document.body.insertAdjacentHTML('beforeend', html)
  return document.body.lastElementChild as HTMLElement
}
/** How the page is laid out: for which keyboard, from where, and how high. */
const laid = () => [
  page.dataset.keyboard,
  page.style.getPropertyValue('--page-top'),
  page.style.getPropertyValue('--page-height')
]
const whole = [undefined, '', '']

beforeEach(() => {
  vi.useFakeTimers()
  finger = true
  vi.stubGlobal('matchMedia', () => ({ matches: finger }))
  vi.stubGlobal('visualViewport', Object.assign(view, { width: 402, height: 874, offsetTop: 0, scale: 1 }))
  lay(402, 874)
  page = field('<div></div>')
  stop = keepPageVisible(page)
})
afterEach(() => {
  stop()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps the page above the keyboard of an iPhone, which pushes it up', () => {
  const message = field('<textarea class="chat-input"></textarea>')
  expect(laid()).toEqual(whole)
  message.focus()
  expect(laid()).toEqual(whole)
  see({ height: 505, offsetTop: 369 })
  expect(laid()).toEqual(['message', '369px', '505px'])
  see({ offsetTop: 59 }, 'scroll')
  expect(laid()).toEqual(['message', '59px', '505px'])
  message.blur()
  see({ height: 874, offsetTop: 0 })
  expect(laid()).toEqual(whole)
})

it('tells of a keyboard that makes the window lower, as on Android', () => {
  const message = field('<textarea class="chat-input"></textarea>')
  message.focus()
  lay(402, 560)
  see({ height: 560 })
  expect(laid()).toEqual(['message', '0px', '560px'])
  // The Back button puts the keyboard away, and leaves the box as it is.
  lay(402, 874)
  see({ height: 874 })
  expect(laid()).toEqual(whole)
  lay(402, 560)
  see({ height: 560 })
  expect(laid()).toEqual(['message', '0px', '560px'])
})

it('moves nothing between the press on Send, which takes the focus, and the click', () => {
  const message = field('<textarea class="chat-input"></textarea>')
  message.focus()
  see({ height: 505, offsetTop: 369 })
  message.blur()
  see({ offsetTop: 360 }, 'scroll')
  vi.advanceTimersByTime(300)
  expect(laid()).toEqual(['message', '360px', '505px'])
})

it('stays with somebody who puts the finger into the box again', () => {
  const message = field('<textarea class="chat-input"></textarea>')
  message.focus()
  see({ height: 505, offsetTop: 369 })
  message.blur()
  message.focus()
  // The other end of the page.
  see({ offsetTop: 0 }, 'scroll')
  vi.advanceTimersByTime(1000)
  expect(laid()).toEqual(['message', '0px', '505px'])
})

it('knows that there is no keyboard without a field', () => {
  const message = field('<textarea class="chat-input"></textarea>')
  message.focus()
  // Another app takes the lower half of the screen, while somebody writes on keys of their own.
  lay(402, 430)
  see({ height: 430 })
  message.blur()
  vi.advanceTimersByTime(1000)
  expect(laid()).toEqual(whole)
  // The window has this height from now on, and the keyboard takes a part of that.
  message.focus()
  see({ height: 430 })
  expect(laid()).toEqual(whole)
  lay(402, 200)
  see({ height: 200 })
  expect(laid()).toEqual(['message', '0px', '200px'])
})

it('lets go of the page when a button takes the focus, whatever makes the window low', () => {
  field('<textarea class="chat-input"></textarea>').focus()
  // Another app takes the lower half of the screen. The box has the focus still.
  lay(402, 380)
  see({ height: 380 })
  expect(laid()).toEqual(['message', '0px', '380px'])
  field('<button></button>').focus()
  vi.advanceTimersByTime(1000)
  expect(laid()).toEqual(whole)
})

it.each(['<input>', '<textarea></textarea>'])(
  'leaves the buttons where they are for %s of a sheet',
  (other) => {
    field(other).focus()
    see({ height: 505, offsetTop: 100 })
    expect(laid()).toEqual(['other', '100px', '505px'])
  }
)

it('measures anew when the phone is turned', () => {
  const message = field('<textarea class="chat-input"></textarea>')
  message.focus()
  lay(874, 402)
  see({ width: 874, height: 402 })
  expect(laid()).toEqual(whole)
  see({ height: 154, offsetTop: 248 })
  expect(laid()).toEqual(['message', '248px', '154px'])
})

it('knows the keyboard of an Android phone that is turned while somebody writes', () => {
  lay(412, 780)
  see({ width: 412, height: 780 })
  field('<textarea class="chat-input"></textarea>').focus()
  lay(412, 480)
  see({ height: 480 })
  expect(laid()).toEqual(['message', '0px', '480px'])
  // On its side, and with the keyboard still open.
  lay(890, 130)
  see({ width: 890, height: 130 })
  expect(laid()).toEqual(['message', '0px', '130px'])
  lay(890, 332)
  see({ height: 332 })
  expect(laid()).toEqual(whole)
  // The box has kept the focus. Another tap on it opens the keyboard, and the phone is turned back.
  lay(890, 130)
  see({ height: 130 })
  lay(412, 480)
  see({ width: 412, height: 480 })
  expect(laid()).toEqual(['message', '0px', '480px'])
  lay(412, 780)
  see({ height: 780 })
  expect(laid()).toEqual(whole)
})

it('leaves the page where it is while somebody looks closer at what they write', () => {
  field('<textarea class="chat-input"></textarea>').focus()
  see({ height: 505, offsetTop: 369 })
  see({ width: 201, height: 252.5, scale: 2, offsetTop: 500 })
  see({ offsetTop: 600 }, 'scroll')
  expect(laid()).toEqual(['message', '369px', '505px'])
  // The keyboard goes, and they still look closer.
  see({ height: 437, offsetTop: 0 })
  expect(laid()).toEqual(whole)
})

it('lets go of the page when the phone is turned while somebody looks closer', () => {
  field('<textarea class="chat-input"></textarea>').focus()
  see({ height: 505, offsetTop: 369 })
  see({ width: 201, height: 252.5, scale: 2 })
  lay(874, 402)
  see({ width: 437, height: 77, offsetTop: 248 })
  see({ offsetTop: 260 }, 'scroll')
  expect(laid()).toEqual(whole)
  see({ width: 874, height: 154, scale: 1, offsetTop: 248 })
  expect(laid()).toEqual(['message', '248px', '154px'])
})

// Read off Safari at 115 %. The scale is that of the page zoom, and nobody has pinched the page.
it('fits a page that Safari shows larger', () => {
  lay(350, 622)
  see({ width: 350, height: 622, scale: 1.15 })
  field('<textarea class="chat-input"></textarea>').focus()
  see({ height: 357.8, offsetTop: 264 })
  expect(laid()).toEqual(['message', '264px', '357.8px'])
})

it('takes nothing else for a keyboard', () => {
  field('<textarea class="chat-input"></textarea>').focus()
  // What iOS can forget to give back, and what the bars of a browser take.
  see({ height: 786 })
  expect(laid()).toEqual(whole)
  // Somebody looks closer.
  see({ width: 201, height: 437, scale: 2 })
  expect(laid()).toEqual(whole)
  // A window on a computer.
  finger = false
  lay(402, 500)
  see({ width: 402, height: 500, scale: 1 })
  expect(laid()).toEqual(whole)
})

it('leaves the page alone when it has been stopped', () => {
  const message = field('<textarea class="chat-input"></textarea>')
  message.focus()
  see({ height: 505, offsetTop: 369 })
  message.blur()
  stop()
  expect(laid()).toEqual(whole)
  message.focus()
  see({ height: 400 })
  see({ offsetTop: 300 }, 'scroll')
  expect(laid()).toEqual(whole)
})

it('leaves a page alone in a browser that cannot tell', () => {
  stop()
  vi.stubGlobal('visualViewport', undefined)
  stop = keepPageVisible(page)
  field('<input>').focus()
  expect(laid()).toEqual(whole)
})
