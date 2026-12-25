import { expect, test, type Page } from '@playwright/test'

import { roomAbove, watchStage } from './support/stage'

/**
 * How far a visitor can take the view. The real app in its default room, against the dev server or, with
 * E2E_SERVER=preview, a production build:
 *
 *   pnpm exec playwright test tests/view.spec.ts --project chromium
 */

/** Turns the wheel until the view cannot go back any further. */
async function goBack(page: Page) {
  for (let turn = 0; turn < 20; turn++) await page.mouse.wheel(0, 240)
}

/** Takes hold of the scene beside the avatar and pulls it down, which takes the view up. */
async function goUp(page: Page) {
  await page.mouse.move(200, 120)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) await page.mouse.move(200, 120 + step * 50)
  await page.mouse.up()
}

test('the view stays below the ceiling, however far up and back it is taken', async ({ page }) => {
  test.setTimeout(120_000)
  await watchStage(page)
  await page.addInitScript(() => localStorage.setItem('ci_avatar_onboarded', 'true'))
  await page.goto('/?env=datacenter-1970s')
  await expect(page.getByRole('button', { name: 'Show moves' })).toBeVisible({ timeout: 90_000 })
  await expect.poll(() => roomAbove(page), { timeout: 30_000 }).toBeGreaterThan(0)
  const low = (await roomAbove(page))!

  await page.mouse.move(200, 120)
  for (let time = 0; time < 3; time++) {
    await goBack(page)
    await goUp(page)
    // The view follows the hand with a delay, and is held back once a frame.
    await page.waitForTimeout(1500)
  }
  const high = await roomAbove(page)
  expect(high, 'the camera went through the ceiling').toBeGreaterThan(0)
  expect(high, 'the view did not go up').toBeLessThan(low - 0.2)
})
