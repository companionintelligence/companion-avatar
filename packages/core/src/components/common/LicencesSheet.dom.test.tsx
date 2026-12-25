import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { licenceDocuments } from './licenceDocuments'
import { LicencesSheet } from './LicencesSheet'

const documents = [
  { title: 'Third-party notices', url: 'licenses/THIRD-PARTY-NOTICES.txt' },
  { title: 'App licence', url: 'licenses/LICENSE.txt' }
]

afterEach(() => vi.unstubAllGlobals())

describe('LicencesSheet', () => {
  it('lists the notices and the app licence the iOS build writes', () => {
    expect(licenceDocuments().map((item) => item.url)).toEqual([
      'licenses/THIRD-PARTY-NOTICES.txt',
      'licenses/LICENSE.txt'
    ])
  })

  it('reads the chosen file from the app, and goes back to the list', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('MIT License, Copyright (c) someone'))
    vi.stubGlobal('fetch', fetchMock)
    render(<LicencesSheet documents={documents} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'App licence' }))

    expect(await screen.findByText('MIT License, Copyright (c) someone')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('licenses/LICENSE.txt', expect.anything())
    expect(screen.getByRole('dialog', { name: 'App licence' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'Third-party notices' })).toBeInTheDocument()
  })

  it.each([
    ['is not there', new Response('Not found', { status: 404 })],
    ['comes back as the app’s own page', new Response('<!doctype html><html></html>')]
  ])('says so when a file %s', async (_case, response) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    render(<LicencesSheet documents={documents} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Third-party notices' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This build does not include this file.')
  })

  it('closes from its button, a tap beside it or Escape', async () => {
    const onClose = vi.fn()
    const outside = vi.fn()
    render(
      <div onClick={outside}>
        <LicencesSheet documents={documents} onClose={onClose} />
      </div>
    )
    const dialog = screen.getByRole('dialog', { name: 'Licences and notices' })

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(dialog.parentElement as HTMLElement)
    dialog.focus()
    await userEvent.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(3)
    expect(outside).not.toHaveBeenCalled()
  })
})
