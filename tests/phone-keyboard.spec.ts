import { expect as expectNow, test, type Locator, type Page } from '@playwright/test'

/** On a busy computer the page takes longer than the usual five seconds to lay itself out anew. */
const expect = expectNow.configure({ timeout: 20_000 })

/**
 * The page beside a phone's keyboard. An iPhone's keyboard lies over the window, and only `visualViewport` tells how much
 * of the page is left. No browser here has such a keyboard, so the page gets a viewport that says what an iPhone says.
 * An Android phone makes the window itself lower. Needs no LLM server:
 *
 *   pnpm exec playwright test tests/phone-keyboard.spec.ts --project chromium
 */
interface Phone {
  /** Its window, and what its clock and camera take of that. */
  width: number
  height: number
  clock: number
  /** What can be seen while somebody writes, and how far iOS has pushed the page up for that. */
  beside: { height: number; top: number }
}
const IN_SAFARI: Phone = { width: 402, height: 714, clock: 0, beside: { height: 411, top: 272 } }
// An estimate. Those above were read off an iPhone in the simulator.
const LARGE_IN_THE_APP: Phone = { width: 440, height: 956, clock: 62, beside: { height: 577, top: 379 } }

test.use({ hasTouch: true, isMobile: true })

const open = async (page: Page) => {
  await page.addInitScript(() => {
    localStorage.setItem('ci_avatar_onboarded', 'true')
    Object.assign(window, { __APP_CONFIG__: { llm: { llm_provider: 'script' } } })
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.locator('canvas').first().waitFor({ timeout: 45_000 })
}

/** From now on the page sees what `phone` reports, and `see` changes that. */
const likeAnIPhone = async (page: Page, { width, height, clock }: Phone) => {
  await page.setViewportSize({ width, height })
  const browser = await page.context().newCDPSession(page)
  await browser.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: clock } })
  await page.addInitScript(
    (size) => {
      const view = Object.assign(new EventTarget(), {
        ...size,
        offsetLeft: 0,
        offsetTop: 0,
        pageLeft: 0,
        pageTop: 0,
        scale: 1
      })
      Object.defineProperty(window, 'visualViewport', { value: view })
    },
    { width, height }
  )
}
const see = (page: Page, { height, top }: Phone['beside']) =>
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

for (const [name, phone] of Object.entries({
  'an iPhone in Safari': IN_SAFARI,
  'a large iPhone in the app': LARGE_IN_THE_APP
})) {
  test(`the avatar and the message box stay in view beside the keyboard of ${name}`, async ({ page }) => {
    await likeAnIPhone(page, phone)
    await open(page)
    const [all, scene] = [page.locator('#root'), page.locator('canvas').first()]
    const message = page.getByRole('textbox', { name: 'Message' })
    const log = page.getByRole('region', { name: 'Chat log' })
    await expect(log).toBeVisible()

    const { height, top } = phone.beside
    await message.tap()
    await see(page, phone.beside)
    await expect.poll(() => rows(all)).toEqual({ top, bottom: top + height })
    // The scene has a thin frame.
    await expect.poll(async () => (await rows(scene)).bottom).toBeGreaterThan(top + height - 3)
    expect((await rows(scene)).top).toBeLessThan(top + 3)
    expect((await rows(message)).top).toBeGreaterThan(top + height / 2)
    expect((await rows(message)).bottom).toBeLessThanOrEqual(top + height)
    // It would cover the face.
    await expect(log).toBeHidden()

    // A tap on Send takes the focus away before the keyboard goes. The page must not move from under the finger.
    await message.fill('Hello there')
    await page.getByRole('button', { name: 'Send message' }).tap()
    await expect(message).toHaveValue('')
    await see(page, { height: phone.height, top: 0 })
    await expect.poll(() => rows(all)).toEqual({ top: 0, bottom: phone.height })
    await expect(log).toContainText('Hello there')
  })
}

test('a chat opened beside the keyboard is still open without it', async ({ page }) => {
  await likeAnIPhone(page, IN_SAFARI)
  await open(page)
  const log = page.getByRole('region', { name: 'Chat log' })
  await page.getByRole('button', { name: 'Hide Chat' }).tap()
  await page.getByRole('textbox', { name: 'Message' }).tap()
  await see(page, IN_SAFARI.beside)
  await page.getByRole('button', { name: 'Show Chat' }).tap()
  await expect(log).toBeVisible()
  await see(page, { height: IN_SAFARI.height, top: 0 })
  await page.waitForTimeout(500)
  await expect(log).toBeVisible()
})

test('the settings fit beside an iPhone’s keyboard, and stay where somebody scrolled to', async ({
  page
}) => {
  const { beside } = IN_SAFARI
  await likeAnIPhone(page, IN_SAFARI)
  await open(page)
  await page.getByRole('button', { name: 'Show Controls' }).tap()
  await page.getByRole('button', { name: 'Settings', exact: true }).tap()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  const field = settings.getByLabel('Custom avatar URL')
  await field.scrollIntoViewIfNeeded()
  await field.tap()
  await see(page, beside)
  const save = settings.getByRole('button', { name: 'Save' })
  await expect.poll(async () => (await rows(save)).bottom).toBeLessThan(beside.top + beside.height)
  expect((await rows(settings.getByRole('heading', { name: 'Settings' }))).top).toBeGreaterThan(beside.top)
  await expect(field).toBeInViewport()

  // Somebody scrolls to another setting, and the page moves a little under the finger.
  const list = settings.getByRole('heading', { name: 'Settings' }).locator('xpath=following-sibling::div[1]')
  await list.evaluate((element) => element.scrollTo(0, 0))
  await see(page, { ...beside, top: beside.top - 20 })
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
  await settings.getByLabel('Custom avatar URL').tap({ timeout: 30_000 })
  // A tap here also brings into view what nobody could scroll to, so a wheel goes there first.
  const cancel = settings.getByRole('button', { name: 'Cancel' })
  await expect(cancel).not.toBeInViewport()
  await page.mouse.move(420, 60)
  await expect(async () => {
    await page.mouse.wheel(0, 400)
    await expect(cancel).toBeInViewport({ ratio: 1, timeout: 200 })
  }).toPass({ timeout: 20_000 })
  await cancel.tap({ timeout: 30_000 })
  await expect(settings).toBeHidden()
})
