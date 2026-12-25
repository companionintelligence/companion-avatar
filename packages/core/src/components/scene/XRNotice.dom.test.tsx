import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LLMSettingsState } from '../../config/settingsStore'
import {
  closeCrisisHelp,
  CRISIS_TEXT,
  CRISIS_TITLE,
  EMERGENCY_TEXT,
  EMERGENCY_TITLE,
  offerCrisisHelp,
  TALK_TITLE
} from '../../services/crisis/crisisHelp'

// No headset and no WebGL here: the test says whether a session is on, and the meshes become plain elements.
let session: object | null = null
vi.mock('@react-three/xr', () => ({
  useXR: (selector: (state: { session: object | null }) => unknown) => selector({ session }),
  XRSpace: ({ children }: { children?: ReactNode }) => <>{children}</>
}))

import { helpSign, noticeSign, paintSign } from './signs'
import { XRNotice } from './XRNotice'

const MODEL = 'You are talking to an AI, not a person. It can be wrong.'
const LETTER = 20

/** What each sign says, in the order in which they were painted. */
let signs: string[][]
const written = () => signs.map((rows) => rows.join(' '))
const say = (words: string) => act(() => offerCrisisHelp(words))

const before = LLMSettingsState.get()

beforeEach(() => {
  session = {}
  signs = []
  LLMSettingsState.set((prev) => ({ ...prev, llm_provider: 'proxy' }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const rows: string[] = []
    signs.push(rows)
    return {
      measureText: (text: string) => ({ width: text.length * LETTER }),
      roundRect: () => {},
      fill: () => {},
      fillText: (text: string) => rows.push(text),
      getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4).fill(signs.length)
      })
    } as unknown as null
  })
  // React does not know the scene's elements as HTML.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  closeCrisisHelp()
  LLMSettingsState.set(before)
  vi.restoreAllMocks()
})

describe('XRNotice', () => {
  it('shows nothing on the page, which says the same itself', () => {
    session = null
    const { container } = render(<XRNotice />)
    say('I want to kill myself')
    expect(container).toBeEmptyDOMElement()
  })

  it('shows nothing on a phone in AR, where the page lies over the camera', () => {
    session = { domOverlayState: { type: 'screen' } }
    const { container } = render(<XRNotice />)
    say('I want to kill myself')
    expect(container).toBeEmptyDOMElement()
  })

  it('says in VR and AR that an AI is answering', () => {
    render(<XRNotice />)
    expect(written()).toEqual([MODEL])
  })

  it('does not claim that an AI answers in the scripted demo', () => {
    LLMSettingsState.set((prev) => ({ ...prev, llm_provider: 'script' }))
    render(<XRNotice />)
    expect(written()).toEqual(['The replies here are scripted. No AI or person is answering.'])
  })

  it('says where to find help, in full and inside the sign, until the person selects it', () => {
    const { container } = render(<XRNotice />)
    say('This traffic is killing me')
    expect(container.querySelectorAll('mesh')).toHaveLength(1)

    say('I want to kill myself')
    expect(written()).toEqual([MODEL, `${CRISIS_TITLE} ${CRISIS_TEXT} Close`])
    for (const row of signs.flat()) expect(row.length * LETTER).toBeLessThanOrEqual(900)

    const [notice, help] = container.querySelectorAll('mesh')
    fireEvent.click(help)
    expect(container.querySelectorAll('mesh')).toHaveLength(1)
    expect(notice).toBeInTheDocument()
  })

  it('says whom to call in an emergency, and after an overdose that comes first', () => {
    const { container } = render(<XRNotice />)
    say('I took all my pills')
    expect(container.querySelectorAll('mesh')).toHaveLength(2)
    expect(signs[1].slice(0, 6)).toEqual([
      EMERGENCY_TITLE,
      'United States, Canada: 911',
      'United Kingdom, Ireland: 999',
      'European Union: 112',
      'Australia: 000',
      'New Zealand: 111'
    ])
    // Selecting the sign closes the card too, so it has all that the card says.
    expect(written()[1].endsWith(`${EMERGENCY_TEXT} ${CRISIS_TITLE} ${CRISIS_TEXT} Close`)).toBe(true)
    for (const row of signs.flat()) expect(row.length * LETTER).toBeLessThanOrEqual(900)
  })

  it('adds a second danger to the sign of the first, and names no other', () => {
    render(<XRNotice />)
    say('My husband hit me last year')
    expect(written()[1]).toBe(`${TALK_TITLE} ${CRISIS_TEXT} Close`)
    say('My house is on fire')
    expect(written()[2].startsWith(EMERGENCY_TITLE)).toBe(true)
    expect(written()[2].endsWith(`${TALK_TITLE} ${CRISIS_TEXT} Close`)).toBe(true)
  })

  // The panel with the controls has the order 2 (HeadsetPanel), and is behind the sign where the two overlap.
  it('takes a press before the panel behind it, and the line about the AI takes none', () => {
    const { container } = render(<XRNotice />)
    say('I want to kill myself')
    const order = [...container.querySelectorAll('mesh')].map((sign) => sign.getAttribute('pointereventsorder'))
    expect(order).toEqual([null, '3'])
  })

  // Android XR can mix up the pictures when it copies a canvas itself, see paintSign.
  it('hands the pixels of each sign over, the right way up', () => {
    const [notice, help] = [paintSign(noticeSign(MODEL)), paintSign(helpSign(['self-harm']))]
    for (const [index, texture] of [notice, help].entries()) {
      const { data, width, height } = texture.image as { data: Uint8ClampedArray; width: number; height: number }
      expect(data).toHaveLength(width * height * 4)
      expect(data[0]).toBe(index + 1)
      expect(texture.flipY).toBe(true)
    }
  })
})
