import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { RocketboxCredits } from './RocketboxCredits'
import { ROCKETBOX_CREDIT, ROCKETBOX_LICENCE } from './rocketboxCreditText'

describe('RocketboxCredits', () => {
  it('credits the Microsoft Rocketbox library under the MIT licence, and says it is not endorsed', () => {
    render(<RocketboxCredits />)

    expect(screen.getByText(ROCKETBOX_CREDIT)).toBeInTheDocument()
    expect(ROCKETBOX_CREDIT).toContain('copyright (c) 2020 Microsoft, MIT licence')
    expect(ROCKETBOX_CREDIT).toContain('Not affiliated with or endorsed by Microsoft.')
  })

  it('gives the licence text behind a disclosure, closed until it is opened', () => {
    render(<RocketboxCredits />)

    const summary = screen.getByText('MIT licence text')
    expect(summary.closest('details')).not.toHaveAttribute('open')
    expect(screen.getByText(/Permission is hereby granted, free of charge/)).toBeInTheDocument()
  })

  it('holds the copyright and the permission notice the library licence gives', () => {
    expect(ROCKETBOX_LICENCE.startsWith('MIT License\n\nCopyright (c) 2020 Microsoft\n\nPermission is hereby granted')).toBe(true)
    expect(ROCKETBOX_LICENCE).toContain(
      'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.'
    )
  })
})
