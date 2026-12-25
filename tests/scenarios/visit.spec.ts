import { expect, test, type Page } from '@playwright/test'

import { sceneFor } from '../../packages/core/src/components/scene/environment/scenes'
import { avatarAt, bodyOnScreen, handHeight, onPage, watchStage, type Spot } from '../support/stage'
import { CHAT_INPUT, DIRECTED_SCRIPT_INIT } from './_scenario'

/**
 * L4 · A visit: somebody walks the avatar about, asks for things, looks through the gallery, and changes the avatar
 * and the scene. The real app, in the kitchen, with its written replies and its own frames and clock. Everything waits
 * for what the page shows or for where the avatar is, and for no set time.
 *
 * The avatar moves at most a twentieth of a second at each frame, so a visit takes as long as its frames do. A Mac has
 * a graphics processor to draw them. Elsewhere the configuration's software has to do.
 */
if (process.platform === 'darwin')
  test.use({
    launchOptions: {
      args: [
        '--enable-gpu',
        '--use-angle=metal',
        '--autoplay-policy=no-user-gesture-required',
        '--mute-audio'
      ]
    }
  })
/** Long enough to cross the room at one frame a second. */
const patience = 240_000
const soon = expect.configure({ timeout: patience })
test.use({ viewport: { width: 1024, height: 768 }, actionTimeout: patience })

const kitchen = sceneFor('kitchen')
const herbs = kitchen.stage.things.find(({ id }) => id === 'herbs')!
/** Open floor that the opening picture shows, clear of the page's buttons. */
const spot: Spot = { x: -1.1, z: -0.9 }

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })

/** Waits until the avatar is within an arm's length of a place. */
const arrives = (page: Page, { x, z }: Spot) =>
  soon
    .poll(
      async () => {
        const at = await avatarAt(page)
        return Math.hypot(at.x - x, at.z - z)
      },
      { message: `the avatar did not get to ${x}, ${z}` }
    )
    .toBeLessThan(0.4)

test('a visitor walks, asks, sits, looks through the gallery, and changes avatar and scene', async ({
  page
}) => {
  test.setTimeout(1_200_000)
  const errors: string[] = []
  page.on('pageerror', ({ name, message }) => errors.push(`${name}: ${message}`))
  // Without a dev server's socket, a file saved meanwhile does not reload the page. It can still give what loads
  // later a second copy of a store, and then a choice in the gallery changes nothing: run the test again.
  await page.routeWebSocket(/.*/, () => {})
  await page.addInitScript(DIRECTED_SCRIPT_INIT)
  await watchStage(page)

  await test.step('opens the kitchen', async () => {
    await page.goto('/?env=kitchen')
    await button(page, 'Continue').click()
    await soon(button(page, 'Show moves')).toBeVisible()
    await soon.poll(() => bodyOnScreen(page)).toBeDefined()
  })

  await test.step('walks to a tapped spot', async () => {
    const { x, y } = await onPage(page, spot)
    await page.mouse.click(x, y)
    await arrives(page, spot)
  })

  await test.step('shows what is asked for by typing', async () => {
    await button(page, 'Show Chat').click()
    const message = page.locator(CHAT_INPUT).first()
    await message.fill('Show me the herbs')
    await message.press('Enter')
    await arrives(page, herbs.stand)
    await soon(page.getByRole('region', { name: 'Chat log' }).getByText(herbs.line)).toBeVisible()
    // She points at them for a while. The page offers to stop her until she has finished.
    await soon(page.locator('.move-stop')).toBeHidden()
    await button(page, 'Hide Chat').click()
  })

  await test.step('makes a gesture at the press of a button', async () => {
    await button(page, 'Show moves').click()
    await page.getByRole('tab', { name: 'Gestures' }).click()
    const before = await handHeight(page)
    await button(page, 'Wave').click()
    await soon.poll(() => handHeight(page), { intervals: [100] }).toBeGreaterThan(before + 0.3)
  })

  await test.step('sits down and gets up', async () => {
    await page.getByRole('tab', { name: 'Walk' }).click()
    await button(page, 'Sit down').click()
    await button(page, 'Stand up').click()
    await soon(button(page, 'Sit down')).toBeVisible()
    await button(page, 'Hide moves').click()
  })

  await test.step('changes the avatar in the gallery', async () => {
    const maya = await bodyOnScreen(page)
    await button(page, 'Open the gallery').click()
    await soon(page.getByRole('tab', { name: 'People' })).toBeFocused()
    await page.getByRole('radio', { name: /^Theo/ }).check({ force: true })
    await soon.poll(() => bodyOnScreen(page)).not.toBe(maya)
    await soon.poll(() => bodyOnScreen(page)).toBeDefined()
  })

  await test.step('opens other scenes, with the gallery still there', async () => {
    await page.getByRole('tab', { name: 'Scenes' }).click()
    for (const title of [/^Workshop/, /^Studio/]) {
      const card = page.getByRole('link', { name: title })
      await card.click()
      // The set-up makes every page start with its card, which covers the gallery too.
      await button(page, 'Continue').click()
      await soon(card).toHaveAttribute('aria-current', 'page')
      await soon.poll(() => bodyOnScreen(page)).toBeDefined()
    }
  })

  await test.step('closes the gallery, and opens it again beside the control bar', async () => {
    await button(page, 'Close the gallery').click()
    await expect(page.getByRole('region', { name: 'Gallery' })).toBeHidden()
    // The studio starts with the bar open, and the ends of the bar reach into the button's corner.
    await expect(button(page, 'Hide Controls')).toBeVisible()
    await button(page, 'Open the gallery').click()
    await soon(page.getByRole('tab', { name: 'Scenes' })).toBeFocused()
  })

  expect(errors).toEqual([])
})
