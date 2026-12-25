import { act, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { PageBoundary } from './PageBoundary'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const Broken = (): ReactNode => {
  throw new Error('broken')
}

it.each<[string, () => ReactNode]>([
  ['a part that breaks', () => <Broken />],
  ['a page that cannot be put together', () => Promise.reject(new Error('broken'))]
])('shows a card in place of %s, and the reports still hear of it', async (_, page) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const report = vi.fn()
  vi.stubGlobal('reportError', report)
  await act(async () => render(<PageBoundary>{page()}</PageBoundary>))
  expect(screen.getByRole('alert')).toHaveTextContent('the page has stopped')
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  expect(report).toHaveBeenCalledWith(new Error('broken'))
})
