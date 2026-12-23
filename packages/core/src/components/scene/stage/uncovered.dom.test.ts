import { afterEach, expect, it } from 'vitest'
import { uncovered } from './uncovered'

const box = (left: number, top: number, width: number, height: number, attributes = {}) => {
  const element = Object.assign(document.createElement('div'), {
    getBoundingClientRect: () => new DOMRect(left, top, width, height)
  })
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value))
  return document.body.appendChild(element)
}
const chat = { class: 'chat-panel', 'data-open': true }
afterEach(() => document.body.replaceChildren())

it('is all of the picture while the chat is closed or lies on the message box', () => {
  const picture = box(0, 0, 390, 844)
  box(0, 80, 390, 200, { ...chat, 'data-open': false })
  box(0, 480, 390, 200, { ...chat, 'data-docked': true })
  expect(uncovered(picture)).toEqual({ top: 1, right: 1 })
})

it('is what is left under a chat that hangs from the top of a phone', () => {
  const picture = box(0, 0, 390, 844)
  box(0, 80, 390, 131, chat)
  expect(uncovered(picture)).toEqual({ top: 0.5, right: 1 })
})

it('is what is left under the logo, which a scene without a host has at the top', () => {
  const picture = box(0, 0, 844, 390)
  box(0, 0, 844, 95, { class: 'logo-overlay' }).append(box(346, 17, 152, 61))
  expect(uncovered(picture)).toEqual({ top: 0.6, right: 1 })
  box(564, 6, 280, 300, chat)
  expect(uncovered(picture)).toEqual({ top: 0.6, right: expect.closeTo(0.336, 3) })
})

it('is what is left under the bar of a host, which lies across a phone and in the corner elsewhere', () => {
  const picture = box(0, 0, 320, 568)
  const bar = box(8, 8, 304, 134, { class: 'bay-console' })
  expect(uncovered(picture)).toEqual({ top: 0.5, right: 1 })
  picture.remove()
  bar.remove()
  box(8, 8, 264, 106, { class: 'bay-console' })
  expect(uncovered(box(0, 0, 844, 390))).toEqual({ top: 1, right: 1 })
})

it('is what is left beside a chat at the right, and never nothing', () => {
  const picture = box(0, 0, 844, 390)
  box(564, 6, 280, 300, chat)
  expect(uncovered(picture).top).toBe(1)
  expect(uncovered(picture).right).toBeCloseTo(0.336, 3)
  box(300, 6, 280, 300, chat)
  document.body.children[1].remove()
  expect(uncovered(picture).right).toBe(0.2)
})
