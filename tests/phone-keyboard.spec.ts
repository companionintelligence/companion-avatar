import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * The page beside a phone's keyboard. An iPhone's keyboard lies over the window, and only `visualViewport` tells how much
 * of the page is left. No browser here has such a keyboard, so the page gets a viewport that says what an iPhone 17 Pro
 * said in Safari. An Android phone makes the window itself lower. Needs no LLM server:
 *
 *   pnpm exec playwright test tests/phone-keyboard.spec.ts --project chromium
 */
const IPHONE = { width: 402, height: 714 }
/** What can be seen of it while somebody writes, and how far iOS has pushed the page up for that. */
const BESIDE = { height: 411, top: 272 }

test.use({ viewport: IPHONE, hasTouch: true, isMobile: true })

const open = async (page: Page) => {
  await page.addInitScript(() => {
    localStorage.setItem('ci_avatar_onboarded', 'true')
    Object.assign(window, { __APP_CONFIG__: { llm: { llm_provider: 'script' } } })
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.locator('canvas').first().waitFor({ timeout: 45_000 })
}

/** From now on the page sees what an iPhone reports, and `see` changes that. */
const likeAnIPhone = (page: Page) =>
  page.addInitScript((size) => {
    const view = Object.assign(new EventTarget(), {
      ...size,
      offsetLeft: 0,
      offsetTop: 0,
      pageLeft: 0,
      pageTop: 0,
      scale: 1
    })
    Object.defineProperty(window, 'visualViewport', { value: view })
  }, IPHONE)
const see = (page: Page, { height, top }: typeof BESIDE) =>
  page.evaluate(
    (seen) => {
      const view = window.visualViewport!
      Object.assign(view, seen)
      view.dispatchEvent(new Event('resize'))
    },
    { height, offsetTop: top, pageTop: top }
  )

/** The first and the last row that `part` takes up. */
const rows = async (part: Locator) => {
  const { y, height } = (await part.boundingBox())!
  return { top: Math.round(y), bottom: Math.round(y + height) }
}

test('the avatar and the message box stay in view beside an iPhone’s keyboard', async ({ page }) => {
  await likeAnIPhone(page)
  await open(page)
  const [scene, message] = [page.locator('canvas').first(), page.getByRole('textbox', { name: 'Message' })]
  const log = page.getByRole('region', { name: 'Chat log' })
  await expect(log).toBeVisible()

  await message.tap()
  await see(page, BESIDE)
  const seen = { top: BESIDE.top, bottom: BESIDE.top + BESIDE.height }
  await expect.poll(() => rows(scene)).toEqual(seen)
  expect((await rows(message)).top).toBeGreaterThan(seen.top + BESIDE.height / 2)
  expect((await rows(message)).bottom).toBeLessThanOrEqual(seen.bottom)
  // It would cover the face.
  await expect(log).toBeHidden()

  // A tap on Send takes the focus away before the keyboard goes. The page must not move from under the finger.
  await message.fill('Hello there')
  await page.getByRole('button', { name: 'Send message' }).tap()
  await expect(message).toHaveValue('')
  await see(page, { height: IPHONE.height, top: 0 })
  await expect.poll(() => rows(scene)).toEqual({ top: 0, bottom: IPHONE.height })
  await expect(log).toContainText('Hello there')
})

test('the settings fit beside an iPhone’s keyboard, and stay where somebody scrolled to', async ({ page }) => {
  await likeAnIPhone(page)
  await open(page)
  await page.getByRole('button', { name: 'Show Controls' }).tap()
  await page.getByRole('button', { name: 'Settings', exact: true }).tap()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  const field = settings.getByLabel('Custom avatar URL')
  await field.scrollIntoViewIfNeeded()
  await field.tap()
  await see(page, BESIDE)
  await expect.poll(() => rows(settings.getByRole('button', { name: 'Save' })).then(({ bottom }) => bottom)).toBeLessThan(
    BESIDE.top + BESIDE.height
  )
  expect((await rows(settings.getByRole('heading', { name: 'Settings' }))).top).toBeGreaterThan(BESIDE.top)
  await expect(field).toBeInViewport()

  // Somebody scrolls to another setting, and the page moves a little under the finger.
  const list = settings.getByRole('heading', { name: 'Settings' }).locator('xpath=following-sibling::div[1]')
  await list.evaluate((element) => element.scrollTo(0, 0))
  await see(page, { ...BESIDE, top: BESIDE.top - 20 })
  await page.waitForTimeout(300)
  expect(await list.evaluate((element) => element.scrollTop)).toBe(0)
})

test('all of a sheet scrolls beside the keyboard of an Android phone on its side', async ({ page }) => {
  await page.setViewportSize({ width: 839, height: 380 })
  await open(page)
  await page.getByRole('button', { name: 'Show Controls' }).tap()
  await page.getByRole('button', { name: 'Settings', exact: true }).tap()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByLabel('Custom avatar URL').tap()
  await page.setViewportSize({ width: 839, height: 122 })
  // Each of them can be tapped, which means that nothing lies over it.
  await settings.getByLabel('Custom avatar URL').tap({ timeout: 10_000 })
  await settings.getByRole('button', { name: 'Cancel' }).tap({ timeout: 10_000 })
  await expect(settings).toBeHidden()
})
