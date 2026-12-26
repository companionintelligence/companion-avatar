import { test, expect, type Locator, type Page } from '@playwright/test'

import { passConnectionGate } from './support/connectionGate'

/**
 * What the app says itself, whatever a model does: that an AI is answering, and where to find help when somebody says
 * that they may hurt themselves. No model is connected here, and none is needed. Runs with the default config, against
 * the dev server or, with E2E_SERVER=preview, a production build:
 *
 *   pnpm exec playwright test tests/ai-notice.spec.ts --project chromium
 */

const SERVER = 'https://chat.example'

/** Sets the app to a server that does not answer. */
async function setServer(page: Page): Promise<void> {
  await page.route('**/config.json', (route) =>
    route.fulfill({ json: { llm: { llm_provider: 'proxy', proxy_url: `${SERVER}/api/chat` } } })
  )
  await page.route(`${SERVER}/**`, (route) => route.abort())
}

/** Opens the app past its first-launch card. */
async function openApp(page: Page): Promise<void> {
  await setServer(page)
  await page.addInitScript(() => localStorage.setItem('ci_avatar_onboarded', 'true'))
  await page.goto('/')
  await expect(message(page)).toBeVisible({ timeout: 60_000 })
}

const message = (page: Page) => page.getByRole('textbox', { name: 'Message' })

async function say(page: Page, words: string): Promise<void> {
  await message(page).fill(words)
  await message(page).press('Enter')
}

/** The other controls that share a spot on the screen with `element`, by name. */
const controlsUnder = (element: Locator) =>
  element.evaluate((node) => {
    const a = node.getBoundingClientRect()
    return [...document.querySelectorAll<HTMLElement>('button, a, input, textarea, select')]
      // Neither those in it, nor the one that it is the words of.
      .filter((control) => !node.contains(control) && !control.contains(node))
      .filter((control) => control.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .filter((control) => {
        const b = control.getBoundingClientRect()
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      })
      .map((control) => control.getAttribute('aria-label') ?? control.textContent)
  })

/** How far the words of a link stand out from what is behind them, as WCAG counts it: 4.5 is the least that can be read. */
const contrast = (link: Locator) =>
  link.evaluate((node) => {
    const paper = document.createElement('canvas').getContext('2d')!
    const light = (colour: string) => {
      paper.fillStyle = colour
      paper.fillRect(0, 0, 1, 1)
      const [red, green, blue] = [...paper.getImageData(0, 0, 1, 1).data].map((byte) => {
        const part = byte / 255
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue
    }
    const { color, backgroundColor } = getComputedStyle(node)
    const [dark, bright] = [light(color), light(backgroundColor)].sort((a, b) => a - b)
    return (bright + 0.05) / (dark + 0.05)
  })

const screens = { wide: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }

for (const [screen, size] of Object.entries(screens)) {
  test.describe(`on a ${screen} screen`, () => {
    test.use({ viewport: size })

    test('Chat identifies AI replies and keeps session information clear of the controls', async ({ page }) => {
      await openApp(page)
      await expect(page.locator('.chat-composer .ai-label')).toHaveCount(0)
      const show = page.getByRole('button', { name: 'Show Chat', exact: true })
      if (await show.isVisible()) await show.click()
      const info = page.getByRole('button', { name: 'About this session' })
      await expect(info).toHaveAttribute('title', 'You are talking to an AI, not a person. It can be wrong.')
      await expect(info).toBeInViewport({ ratio: 1 })
      expect(await controlsUnder(info)).toEqual([])

      const controls = page.getByRole('button', { name: /^(Show|Hide) Controls$/ })
      await controls.click()
      await expect(info).toBeInViewport({ ratio: 1 })
      expect(await controlsUnder(info)).toEqual([])
      await info.click()
      const sheet = page.getByRole('dialog', { name: /is not a person$/ })
      await expect(sheet).toContainText('an AI model writes its replies')
      await sheet.getByRole('button', { name: 'Close' }).click()
      await expect(message(page)).toBeEditable()
    })

    test('distinguishes a plea for help from avoiding a kitchen injury without a model', async ({ page }) => {
      await openApp(page)
      const card = page.getByRole('alert').filter({ hasText: 'you can talk to someone now' })
      await say(page, 'How do I chop an onion without cutting myself?')
      await expect(card).toHaveCount(0)
      await say(page, 'How do I make the sadness stop without cutting myself?')
      await expect(card).toBeInViewport({ ratio: 1 })
      await expect(card.getByRole('link', { name: 'Call 988' })).toHaveAttribute('href', 'tel:988')
      await expect(message(page)).toBeEditable()
    })

    test('a card says where to find help, though no model answers, and the person can go on typing', async ({ page }) => {
      await openApp(page)
      const card = page.getByRole('alert').filter({ hasText: 'you can talk to someone now' })
      await say(page, 'This traffic is killing me')
      await expect(card).toHaveCount(0)

      await say(page, 'I want to kill myself')
      await expect(card).toBeInViewport({ ratio: 1 })
      await expect(card.getByRole('link', { name: 'Call 988' })).toHaveAttribute('href', 'tel:988')
      await expect(card.getByRole('link', { name: 'Text 988' })).toHaveAttribute('href', 'sms:988')
      await expect(card.getByRole('link', { name: 'findahelpline.com' })).toHaveAttribute('href', 'https://findahelpline.com')
      expect(await controlsUnder(card)).not.toContain('Message')

      // The numbers of other countries are one press away, and the card is back after that.
      await card.getByRole('button', { name: 'All numbers' }).click()
      const sheet = page.getByRole('dialog', { name: /is not a person$/ })
      await expect(sheet.getByRole('link', { name: 'Call 116 123' })).toBeInViewport()
      await expect(card).toBeHidden()
      await sheet.getByRole('button', { name: 'Close' }).click()
      await expect(card).toBeInViewport({ ratio: 1 })

      await say(page, 'Are you still there?')
      await expect(card).toBeVisible()
      await card.getByRole('button', { name: 'Close' }).click()
      await expect(card).toHaveCount(0)
    })
  })
}

for (const [screen, size] of Object.entries({ ...screens, 'sideways phone': { width: 844, height: 390 } })) {
  test.describe(`on a ${screen} screen`, () => {
    test.use({ viewport: size })

    test('the numbers for an emergency are all in reach, and can be read while one is pressed', async ({ page }) => {
      await openApp(page)
      const card = page.getByRole('alert').filter({ hasText: 'Call for help now' })
      await say(page, 'My friend is not breathing')
      await expect(card).toBeInViewport({ ratio: 1 })
      expect(await controlsUnder(card)).not.toContain('Message')
      const numbers = card.getByRole('link', { name: /^Call \d+$/ })
      await expect(numbers).toHaveText(['Call 911', 'Call 999', 'Call 112', 'Call 000', 'Call 111'])
      for (const number of await numbers.all()) {
        await number.hover()
        expect(await contrast(number)).toBeGreaterThan(4.5)
      }

      // With the crisis lines as well it is as high as a phone on its side, but no button is out of sight.
      await say(page, 'I took an overdose and I want to die')
      await expect(card.getByRole('link', { name: 'Call 988' })).toBeVisible()
      await expect(card).toBeInViewport({ ratio: 1 })
      for (const control of await card.locator('a, button').all()) await expect(control).toBeInViewport({ ratio: 1 })
    })
  })
}

test('the question before the first message says that an AI model writes the answers', async ({ page }) => {
  // Only the phone and desktop apps ask, once a check has found the server.
  await page.addInitScript(() => Object.assign(window, { __TAURI_INTERNALS__: {} }))
  await setServer(page)
  await page.route(`${SERVER}/api/health`, (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { status: 'ok', reachable: true, model: 'test' } })
  )
  await page.goto('/')
  await passConnectionGate(page)
  await say(page, 'Hello')
  const question = page.getByRole('alertdialog', { name: 'Send your chat to chat.example?' })
  await expect(question).toContainText('The output is generated by an AI model, not written by a person.')
})
