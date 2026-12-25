import { expect, test } from '@playwright/test'

/**
 * Enter VR and Enter AR stay off until an avatar stands in the scene: entered earlier, a headset left its wearer standing
 * where the avatar stands. The browser here only says that it has a headset, and nothing is entered.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const xr = Object.assign(new EventTarget(), { isSessionSupported: async () => true })
    Object.defineProperty(navigator, 'xr', { value: xr })
  })
})

const enter = ['Enter VR', 'Enter AR']

test('Enter VR and Enter AR wait for the avatar', async ({ page }) => {
  let deliver = () => {}
  const delivery = new Promise<void>((resolve) => (deliver = resolve))
  await page.route('**/assets/avatars/**', async (route) => {
    await delivery
    await route.continue()
  })
  await page.goto('/')

  await expect(page.getByRole('status').filter({ hasText: 'Waiting for the avatar' })).toBeVisible()
  for (const name of enter) await expect(page.getByRole('button', { name })).toBeDisabled()

  deliver()
  await expect(page.getByText('VR and AR ready')).toBeVisible({ timeout: 30_000 })
  for (const name of enter) await expect(page.getByRole('button', { name })).toBeEnabled()
})

test('Enter VR and Enter AR open for the orb, which has no file to wait for', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ci_avatar_selected_model', 'orb:green'))
  await page.goto('/')

  await expect(page.getByText('VR and AR ready')).toBeVisible({ timeout: 30_000 })
  for (const name of enter) await expect(page.getByRole('button', { name })).toBeEnabled()
})
