import { afterEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

afterEach(() => {
  vi.unstubAllEnvs()
  localStorage.clear()
})

it('lets a user explicitly enable and disable reporting without waiting for Save', async () => {
  vi.stubEnv('VITE_XR_SENTRY_DSN', 'https://0123456789abcdef0123456789abcdef@o1.ingest.us.sentry.io/42')
  vi.resetModules()
  const { ErrorSharing } = await import('./ErrorSharing')
  const user = userEvent.setup()
  render(<ErrorSharing />)
  const toggle = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Share error codes' })
  expect(toggle.checked).toBe(false)
  await user.click(toggle)
  expect(toggle.checked).toBe(true)
  await user.click(toggle)
  expect(toggle.checked).toBe(false)
})
