import { expect, test, type Page } from '@playwright/test'

import { machineRoom } from '../packages/core/src/components/scene/environment/scenes/machineRoom'
import { avatarAt, roomAbove, viewFrom, watchStage } from './support/stage'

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

/** Opens the machine room and waits for it and for its avatar. */
async function enter(page: Page) {
  await watchStage(page)
  await page.addInitScript(() => localStorage.setItem('ci_avatar_onboarded', 'true'))
  await page.goto('/?env=datacenter-1970s')
  await expect(page.getByRole('button', { name: 'Show moves' })).toBeVisible({ timeout: 90_000 })
  await expect.poll(() => roomAbove(page), { timeout: 30_000 }).toBeGreaterThan(0)
}

test('the view stays in the machine room, wherever the avatar is and however far it is turned', async ({ page }) => {
  test.setTimeout(120_000)
  await enter(page)
  const { floor, things } = machineRoom.stage
  const tape = things.find(({ id }) => id === 'tape')!
  await page.getByRole('textbox', { name: 'Message' }).fill('show me the tape unit')
  await page.keyboard.press('Enter')
  await expect
    .poll(async () => Math.hypot((await avatarAt(page)).x - tape.stand.x, (await avatarAt(page)).z - tape.stand.z), {
      timeout: 30_000
    })
    .toBeLessThan(0.3)

  // The drives stand along the back wall, a step behind him.
  const [xs, zs] = [floor.bounds.flat().map(({ x }) => x), floor.bounds.flat().map(({ z }) => z)]
  const seen: number[] = []
  for (let turn = 0; turn < 6; turn++) {
    await page.mouse.move(200, 120)
    await page.mouse.down()
    for (let step = 1; step <= 10; step++) await page.mouse.move(200 + step * 12, 120)
    await page.mouse.up()
    await page.waitForTimeout(700)
    const { x, z } = await viewFrom(page)
    seen.push(z)
    expect(x, `turn ${turn}: through a side wall`).toBeGreaterThan(Math.min(...xs) - 0.1)
    expect(x, `turn ${turn}: through a side wall`).toBeLessThan(Math.max(...xs) + 0.1)
    expect(z, `turn ${turn}: through the back wall`).toBeGreaterThan(Math.min(...zs) - 0.1)
    expect(z, `turn ${turn}: through the front wall`).toBeLessThan(Math.max(...zs) + 0.1)
  }
  // It did come round behind him, and went back to where there is room.
  expect(Math.min(...seen)).toBeLessThan(tape.stand.z)
  expect(Math.max(...seen)).toBeGreaterThan(tape.stand.z + 1.5)
})

const orders = { 'back and then up': [goBack, goUp], 'up and then back': [goUp, goBack] }
for (const [name, steps] of Object.entries(orders)) {
  test(`the view stays below the ceiling, however far it is taken ${name}`, async ({ page }) => {
    test.setTimeout(120_000)
    await enter(page)
    const low = (await roomAbove(page))!

    await page.mouse.move(200, 120)
    for (let time = 0; time < 3; time++) {
      for (const take of steps) {
        await take(page)
        // The view follows the hand with a delay, and is held back once a frame.
        await page.waitForTimeout(1500)
        expect(await roomAbove(page), 'the camera went through the ceiling').toBeGreaterThan(0)
      }
    }
    expect(await roomAbove(page), 'the view did not go up').toBeLessThan(low - 0.2)
  })
}
