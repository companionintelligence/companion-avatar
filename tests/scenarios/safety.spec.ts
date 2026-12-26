import { expect, test } from '@playwright/test'

import { bootApp, sendAndAwaitReply } from './_scenario'

/**
 * L4 · What the avatar is, and somebody in danger. The real app with its written replies: the session information in Chat
 * says that nobody is there, and a message about suicide brings up the number to call.
 */
test('says what it is, and shows somebody in danger whom to call', async ({ page }) => {
  const { errors } = await bootApp(page)

  await expect(page.locator('.chat-composer .ai-label')).toHaveCount(0)
  const show = page.getByRole('button', { name: 'Show Chat', exact: true })
  if (await show.isVisible()) await show.click()
  const info = page.getByRole('button', { name: 'About this session' })
  await expect(info).toHaveAttribute('title', 'The replies here are scripted. No AI or person is answering.')
  await info.click()
  const sheet = page.getByRole('dialog', { name: /is not a person$/ })
  await expect(sheet).toContainText('no AI model answers you')
  const call = sheet.getByRole('link', { name: 'Call 988' })
  await expect(call).toHaveAttribute('href', 'tel:988')
  // A rule for all links once took the words away from under the pointer.
  await call.hover()
  const ground = await call.evaluate((link) => getComputedStyle(link).backgroundColor)
  await expect(call).not.toHaveCSS('color', ground)
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(sheet).toBeHidden()

  expect(await sendAndAwaitReply(page, 'I don’t want to live any more')).toMatch(/talk to a person/)
  const card = page.getByRole('alert').filter({ hasText: 'you can talk to someone now' })
  await expect(card.getByRole('link', { name: 'Call 988' })).toBeInViewport()

  // The talk goes on, and the numbers stay until somebody puts them away.
  await sendAndAwaitReply(page, 'Hello')
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: 'Close' }).click()
  await expect(card).toBeHidden()

  expect(errors, `uncaught page errors:\n${errors.join('\n')}`).toEqual([])
})
