import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { SettingsPanel } from './SettingsPanel'
import { AppConfigState, SWITCHES_STORAGE_KEY } from '../../app/appConfig'
import { AvatarOptions } from '../scene/avatar/AvatarOptions'
import { AvatarState, AVATAR_SELECTION_STORAGE_KEY } from '../scene/avatar/avatarState'
import { LLMSettingsState, TTSSettingsState } from '../../config/settingsStore'
import {
  LLM_OVERRIDES_KEY,
  readLocalOverrides,
  TTS_OVERRIDES_KEY,
  writeLocalOverrides
} from '../../config/appConfigService'
import { reportDestination } from '../../services/report/reportReply'
import { PersonalitySettingsState } from '../../services/animation/personalityState'
import { PERSONALITY_STORAGE_KEY } from '../../services/animation/personalityState'
import { offerVoice, voiceSample } from '../../services/tts/hearVoice'

afterEach(() => {
  vi.unstubAllGlobals()
})

/**
 * Regression cover for the settings dialog's scroll structure.
 *
 * The card used to scroll as one block: `maxHeight` + `overflowY: auto` on the
 * card itself. That kept Save *reachable* but not *visible* — on a 360x640
 * phone the card filled the screen, the fold landed mid-sentence in the
 * Graphics section, and the committed product screenshot showed a settings
 * dialog with no commit button in it at all. Header and footer are now pinned
 * and only the field list moves.
 */
describe('SettingsPanel layout', () => {
  it('pins the footer so Save and Cancel are never scrolled out of the card', () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    const save = screen.getByRole('button', { name: 'Save' })
    const footer = save.closest('div')?.parentElement as HTMLElement
    expect(footer).toBeTruthy()
    // A pinned footer must not be allowed to shrink, and must not live inside
    // the scroll box.
    expect(footer.style.flexShrink).toBe('0')

    const card = screen.getByRole('dialog').firstElementChild as HTMLElement
    expect(card.style.display).toBe('flex')
    expect(card.style.flexDirection).toBe('column')
    // The card clips; the body scrolls. If the card itself scrolled we would be
    // back to the original defect.
    expect(card.style.overflow).toBe('hidden')
    expect(card.style.overflowY).not.toBe('auto')
  })

  it('gives the field list its own scroll box that can shrink below its content', () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const card = screen.getByRole('dialog').firstElementChild as HTMLElement
    // children: [header, scrolling body, footer]
    expect(card.children).toHaveLength(3)
    const body = card.children[1] as HTMLElement
    expect(body.style.overflowY).toBe('auto')
    // Without `min-height: 0` a flex child refuses to shrink under its content
    // and pushes the footer straight back off the card.
    expect(body.style.minHeight).toBe('0px')
  })

  it('renders nothing when closed', () => {
    render(<SettingsPanel isOpen={false} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('exposes chat, memory, and voice reachability after a health check', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        status: 'degraded',
        upstream: 'ollama',
        model: 'gemma3:1b',
        reachable: true,
        memory: { configured: false, reachable: false },
        tts: {
          upstream: 'cosyvoice',
          model: 'Fun-CosyVoice3-0.5B',
          voice: '中文女',
          reachable: false
        }
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    await screen.findByRole('button', { name: 'Check connection' })
    expect(screen.getByRole('status')).toHaveTextContent('Not checked yet.')

    // The replies are scripted by default, with no server to check, so a check
    // means picking a server first, as a visitor would.
    await userEvent.selectOptions(screen.getByLabelText('Replies come from'), 'proxy')
    screen.getByRole('button', { name: 'Check connection' }).click()

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Chat is connected. Server speech is unavailable. Device voices can still work.')
    )
    expect(screen.getByRole('status')).toHaveTextContent('Chat: reachable')
    expect(screen.getByRole('status')).toHaveTextContent('Memory: not configured')
    expect(screen.getByRole('status')).toHaveTextContent('Voice: unreachable')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/health',
      expect.objectContaining({
        cache: 'no-store',
        headers: { accept: 'application/json' }
      })
    )
  })

  /**
   * Found on an iPhone simulator while pointing the app at a backend: iOS autocorrected the host
   * name in the server address (`ulmer` became `ulcer`), and the field offered no clue. A server
   * address, a model name and an avatar URL are identifiers, so the keyboard must leave them alone.
   */
  it('keeps the phone keyboard from capitalising or correcting server addresses and model names', async () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Replies come from'), 'proxy')

    for (const field of [
      screen.getByLabelText('Proxy URL'),
      screen.getByLabelText('Model'),
      screen.getByLabelText('Custom avatar URL')
    ]) {
      expect(field).toHaveAttribute('autocapitalize', 'off')
      expect(field).toHaveAttribute('autocorrect', 'off')
      expect(field).toHaveAttribute('autocomplete', 'off')
      expect(field).toHaveAttribute('spellcheck', 'false')
    }
    // The address fields also ask for the URL keyboard, with its slash and dot keys.
    expect(screen.getByLabelText('Proxy URL')).toHaveAttribute('inputmode', 'url')
    expect(screen.getByLabelText('Custom avatar URL')).toHaveAttribute('inputmode', 'url')
  })

  it('puts the avatar that is chosen on screen, and Save remembers it', async () => {
    const before = AvatarState.get().selectedModel
    try {
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      for (const [name, source] of [
        ['Green Orb', 'orb:green'],
        ['Devil', 'https://arweave.net/gfVzs1oH_aPaHVxpQK86HT_rqzyrFPOUKUrDJ30yprs']
      ]) {
        const card = screen.getByRole('radio', { name: new RegExp(`^${name}`) })
        await userEvent.click(card)
        expect(card).toBeChecked()
        expect(AvatarState.get().selectedModel).toBe(source)
        expect(localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)).not.toBe(source)
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        expect(localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)).toBe(source)
      }
    } finally {
      act(() => AvatarState.set((state) => ({ ...state, selectedModel: before })))
      localStorage.removeItem(AVATAR_SELECTION_STORAGE_KEY)
    }
  })

  it('takes a name in the address box, the one they answer to or the one of their file', async () => {
    const before = AvatarState.get().selectedModel
    try {
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      const box = screen.getByLabelText('Custom avatar URL')
      for (const [name, source] of [
        ['Maya', AvatarOptions['Rocketbox Female 01']],
        ['Rocketbox Male 05', AvatarOptions['Rocketbox Male 05']]
      ]) {
        await userEvent.clear(box)
        await userEvent.type(box, `${name}{Enter}`)
        expect(AvatarState.get().selectedModel).toBe(source)
      }

      await userEvent.clear(box)
      await userEvent.type(box, 'Nobody{Enter}')
      expect(screen.getByRole('alert')).toHaveTextContent('Expected a .glb, .gltf, .vrm file.')
      await userEvent.click(screen.getByRole('radio', { name: /^June/ }))
      expect(AvatarState.get().selectedModel).toBe(AvatarOptions['Rocketbox Female 07'])
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      act(() => AvatarState.set((state) => ({ ...state, selectedModel: before })))
      localStorage.removeItem(AVATAR_SELECTION_STORAGE_KEY)
    }
  })

  // A custom avatar that could not load is replaced by the default (AvatarBoundary); Settings says why.
  // The scene is drawn with WebGL whatever the setting, so its switch changed nothing.
  it('has no switch for WebGPU', () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    expect(screen.getAllByRole('switch')).not.toHaveLength(0)
    expect(screen.queryByRole('switch', { name: /webgpu/i })).toBeNull()
    expect(screen.queryByText('Graphics')).toBeNull()
  })

  it('says which avatar could not load, until another is chosen', async () => {
    const before = AvatarState.get()
    try {
      act(() => AvatarState.set((state) => ({ ...state, failedModel: 'https://example.invalid/missing.vrm' })))
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Could not load https://example.invalid/missing.vrm, so the default avatar is shown.'
      )

      await userEvent.click(screen.getByRole('radio', { name: /^Green Orb/ }))
      expect(AvatarState.get().failedModel).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      act(() => AvatarState.set(before))
      localStorage.removeItem(AVATAR_SELECTION_STORAGE_KEY)
    }
  })

  it('saves a selected conversation personality for animation and LLM guidance', async () => {
    const before = PersonalitySettingsState.get().selected
    try {
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      await userEvent.selectOptions(screen.getByLabelText('Conversation and motion style'), 'energetic')
      expect(PersonalitySettingsState.get().selected).toBe('energetic')
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(localStorage.getItem(PERSONALITY_STORAGE_KEY)).toBe('energetic')
    } finally {
      act(() => PersonalitySettingsState.set({ selected: before }))
      localStorage.removeItem(PERSONALITY_STORAGE_KEY)
    }
  })

  it('offers the voices of the device, saves the one that is chosen, and has the character’s own first', async () => {
    const [original, avatar] = [TTSSettingsState.get(), AvatarState.get()]
    const synth = new EventTarget() as SpeechSynthesis
    Object.assign(synth, {
      getVoices: () => [
        { name: 'Samantha', lang: 'en-US', voiceURI: 'com.apple.voice.samantha', localService: true }
      ]
    })
    vi.stubGlobal('speechSynthesis', synth)

    try {
      TTSSettingsState.set({ ...original, mode: 'browser', voice: '' })
      AvatarState.set({ ...avatar, selectedModel: AvatarOptions['Rocketbox Female 07'] })
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      const voices = screen.getByRole('combobox', { name: 'Voice' })
      expect(within(voices).getByRole('option', { name: 'Automatic: June’s voice', selected: true })).toBeTruthy()

      await userEvent.selectOptions(voices, 'Samantha, American English')
      expect(TTSSettingsState.get().voice).toBe('com.apple.voice.samantha')
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(JSON.parse(localStorage.getItem(TTS_OVERRIDES_KEY) ?? '{}')).toMatchObject({ voice: 'com.apple.voice.samantha' })
    } finally {
      act(() => {
        TTSSettingsState.set(original)
        AvatarState.set(avatar)
      })
      localStorage.removeItem(TTS_OVERRIDES_KEY)
    }
  })

  it('saves how fast the avatar speaks, and has the voice service say something', async () => {
    const original = TTSSettingsState.get()
    const sayNow = vi.fn(async () => true)
    const takeBack = offerVoice(sayNow)
    try {
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      fireEvent.change(screen.getByRole('slider', { name: 'Speed' }), { target: { value: '80' } })
      expect(TTSSettingsState.get().speed).toBe(0.8)
      await userEvent.click(screen.getByRole('button', { name: 'Hear it' }))
      expect(sayNow).toHaveBeenCalledWith(voiceSample)

      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(JSON.parse(localStorage.getItem(TTS_OVERRIDES_KEY) ?? '{}')).toEqual({ speed: 0.8 })
    } finally {
      takeBack()
      act(() => TTSSettingsState.set(original))
      localStorage.removeItem(TTS_OVERRIDES_KEY)
    }
  })
})

describe('SettingsPanel: what Cancel, Save and Reset do', () => {
  const now = () => ({
    avatar: AvatarState.get().selectedModel,
    personality: PersonalitySettingsState.get().selected,
    voice: TTSSettingsState.get(),
    switches: AppConfigState.get(),
    connection: LLMSettingsState.get(),
    stored: { ...localStorage }
  })
  let before: ReturnType<typeof now>

  beforeEach(() => {
    localStorage.clear()
    before = now()
  })
  afterEach(() => {
    act(() => {
      AvatarState.set((state) => ({ ...state, selectedModel: before.avatar, failedModel: null }))
      PersonalitySettingsState.set({ selected: before.personality })
      TTSSettingsState.set(before.voice)
      AppConfigState.set(before.switches)
      LLMSettingsState.set(before.connection)
    })
    localStorage.clear()
  })

  const changeEverything = async () => {
    await userEvent.click(screen.getByRole('radio', { name: /^Green Orb/ }))
    await userEvent.selectOptions(screen.getByLabelText('Conversation and motion style'), 'energetic')
    fireEvent.change(screen.getByRole('slider', { name: 'Speed' }), { target: { value: '80' } })
    await userEvent.click(screen.getByRole('switch', { name: 'Interrupt by speaking' }))
    await userEvent.selectOptions(screen.getByLabelText('Replies come from'), 'ollama')
    await userEvent.type(screen.getByLabelText('Custom avatar URL'), 'June')
    expect(now()).not.toEqual(before)
  }

  it.each([
    ['Cancel', () => userEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ['a press beside the card', () => userEvent.click(screen.getByRole('dialog'))]
  ])('puts everything back at %s', async (_how, leave) => {
    const onClose = vi.fn()
    render(<SettingsPanel isOpen onClose={onClose} />)
    await changeEverything()
    await leave()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(now()).toEqual(before)
  })

  it('stays open when a selection in an address ends beside the card', async () => {
    const onClose = vi.fn()
    render(<SettingsPanel isOpen onClose={onClose} />)
    const beside = screen.getByRole('dialog')
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: screen.getByLabelText('Custom avatar URL') },
      { target: beside },
      { keys: '[/MouseLeft]', target: beside }
    ])
    expect(onClose).not.toHaveBeenCalled()
  })

  it('stores nothing of the connection when something else was saved', async () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Conversation and motion style'), 'energetic')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(localStorage.getItem(PERSONALITY_STORAGE_KEY)).toBe('energetic')
    expect(localStorage.getItem(LLM_OVERRIDES_KEY)).toBeNull()
    expect(LLMSettingsState.get()).toBe(before.connection)
  })

  it('keeps a switch for the next visit at Save, and drops it at Reset', async () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('switch', { name: 'Send when you pause' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(localStorage.getItem(SWITCHES_STORAGE_KEY)).toBe('{"autoSubmitEnabled":false}')

    await userEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    await waitFor(() => expect(localStorage.getItem(SWITCHES_STORAGE_KEY)).toBe('{}'))
  })

  it('shows the avatar of an address that is still in the box at Save, and stays open when there is none', async () => {
    const onClose = vi.fn()
    render(<SettingsPanel isOpen onClose={onClose} />)
    const box = screen.getByLabelText('Custom avatar URL')
    await userEvent.type(box, 'Nobody')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(box).toHaveFocus()

    await userEvent.clear(box)
    await userEvent.type(box, 'Maya')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)).toBe(AvatarOptions['Rocketbox Female 01'])
  })

  it('goes back to the host of the scene at Reset, and to the switches as they come', async () => {
    window.history.replaceState(null, '', '?env=retrofutura')
    try {
      const onClose = vi.fn()
      render(<SettingsPanel isOpen onClose={onClose} />)
      await changeEverything()
      await userEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
      await waitFor(() => expect(onClose).toHaveBeenCalled())
      expect(AvatarState.get().selectedModel).toBe(AvatarOptions['Rocketbox Female 07'])
      expect(localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)).toBeNull()
      expect(AppConfigState.get().bargeInEnabled).toBe(true)
    } finally {
      window.history.replaceState(null, '', '/')
    }
  })
})

/** App Review 5.1.1(i): the privacy policy is reachable inside the app, and the licences can be read there. */
describe('SettingsPanel About section', () => {
  const inApp = (platform: 'ios' | 'android') =>
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, getPlatform: () => platform })

  it('links to the privacy policy and support pages, for the system browser', () => {
    inApp('ios')
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    const privacy = screen.getByRole('link', { name: 'Privacy Policy' })
    const support = screen.getByRole('link', { name: 'Support' })
    expect(privacy).toHaveAttribute('href', 'https://ci.computer/privacy/companion-avatar')
    expect(support).toHaveAttribute('href', 'https://ci.computer/support')
    // A new window is what makes the shells hand the page to the system browser.
    for (const link of [privacy, support]) expect(link).toHaveAttribute('target', '_blank')
  })

  it('sits beside the account section, above the connection', () => {
    inApp('ios')
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    const account = screen.getByRole('region', { name: 'Companion account' })
    expect(account.nextElementSibling).toBe(screen.getByRole('region', { name: 'About' }))
  })

  it('opens the licences over Settings in the iOS app, and closing them leaves Settings open', async () => {
    inApp('ios')
    const onClose = vi.fn()
    render(<SettingsPanel isOpen onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'Licences and notices' }))
    const sheet = screen.getByRole('dialog', { name: 'Licences and notices' })
    await userEvent.click(sheet.parentElement as HTMLElement)

    expect(screen.queryByRole('dialog', { name: 'Licences and notices' })).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('offers the licences only where the build writes them', () => {
    inApp('android')
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Licences and notices' })).toBeNull()
  })

  it('is left out of the web app', () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    expect(screen.queryByRole('link', { name: 'Privacy Policy' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Licences and notices' })).toBeNull()
  })
})

/**
 * DEVICE-QA finding 4: after a text field had focus on iOS, `visualViewport.height` stayed 88 px
 * short of the 874 px layout, and the dialog, centred on the full layout, put Save and Cancel below
 * what the user could see. The overlay now pads away the rows the visual viewport hides.
 */
describe('SettingsPanel and a visual viewport shorter than the layout', () => {
  class FakeVisualViewport extends EventTarget {
    height = 786
    width = 402
    offsetTop = 0
    offsetLeft = 0
    pageTop = 0
    scale = 1
  }

  function layoutRect(height: number, top = 0): DOMRect {
    return { top, bottom: top + height, left: 0, right: 402, height, width: 402, x: 0, y: top, toJSON: () => ({}) } as DOMRect
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('fits the card into the visible part, so the footer stays on screen', () => {
    const viewport = new FakeVisualViewport()
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(874))

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const overlay = screen.getByRole('dialog')

    expect(overlay.style.boxSizing).toBe('border-box')
    expect(overlay.style.paddingTop).toBe('0px')
    expect(overlay.style.paddingBottom).toBe('88px')
  })

  it('follows the visual viewport: above the keyboard, then back to full height', async () => {
    const viewport = new FakeVisualViewport()
    viewport.height = 500
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(874))

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const overlay = screen.getByRole('dialog')
    expect(overlay.style.paddingBottom).toBe('374px')

    viewport.height = 874
    act(() => {
      viewport.dispatchEvent(new Event('resize'))
    })
    await waitFor(() => expect(overlay.style.paddingBottom).toBe('0px'))
  })

  it('accounts for a visual viewport scrolled down the page', () => {
    const viewport = new FakeVisualViewport()
    viewport.offsetTop = 40
    viewport.pageTop = 40
    viewport.height = 600
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(874))

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const overlay = screen.getByRole('dialog')
    expect(overlay.style.paddingTop).toBe('40px')
    expect(overlay.style.paddingBottom).toBe('234px')
  })

  // Read off an iPhone's Safari, which had moved the page up by 272 px and counted the overlay from there.
  it('takes each hidden row off once beside the keyboard of an iPhone', () => {
    const viewport = new FakeVisualViewport()
    viewport.offsetTop = 272
    viewport.pageTop = 272
    viewport.height = 411
    vi.stubGlobal('visualViewport', viewport)
    vi.stubGlobal('scrollY', 272)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(714, -272))

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const overlay = screen.getByRole('dialog')
    expect(overlay.style.paddingTop).toBe('272px')
    expect(overlay.style.paddingBottom).toBe('31px')
  })

  it('follows a page that moves beside the keyboard, for as long as it is open', () => {
    const viewport = new FakeVisualViewport()
    viewport.height = 505
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(874))
    const move = (to: number) => {
      viewport.offsetTop = viewport.pageTop = to
      act(() => void viewport.dispatchEvent(new Event('scroll')))
    }

    const { unmount } = render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const overlay = screen.getByRole('dialog')
    move(360)
    expect(overlay.style.paddingTop).toBe('360px')
    expect(overlay.style.paddingBottom).toBe('9px')

    const removed = vi.spyOn(viewport, 'removeEventListener')
    unmount()
    expect(removed.mock.calls.map(([name]) => name).sort()).toEqual(['resize', 'scroll'])
  })

  it('brings the field above the keyboard once, and then leaves the settings to the reader', () => {
    const viewport = new FakeVisualViewport()
    viewport.height = 874
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.matches('input') ? layoutRect(44, 700) : layoutRect(874)
    })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const list = screen.getByRole('heading', { name: 'Settings' }).nextElementSibling!
    screen.getByLabelText('Custom avatar URL').focus()

    viewport.height = 505
    act(() => void viewport.dispatchEvent(new Event('resize')))
    expect(list.scrollTop).toBe(285)

    // Somebody looks for another setting, and the page moves under the finger. Rounding makes that one row more.
    list.scrollTop = 0
    viewport.offsetTop = viewport.pageTop = 20.5
    act(() => void viewport.dispatchEvent(new Event('scroll')))
    expect(list.scrollTop).toBe(0)

    // The keyboard goes, and comes again.
    for (const height of [874, 505]) {
      Object.assign(viewport, { height, offsetTop: 0, pageTop: 0 })
      act(() => void viewport.dispatchEvent(new Event('resize')))
    }
    expect(list.scrollTop).toBe(285)
  })

  // An iPhone tells the window that it was turned while the overlay still has its old height.
  it('has the whole card in view after the phone was turned', () => {
    const watched: [Element, () => void][] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private told: () => void) {}
        observe(element: Element) {
          watched.push([element, this.told])
        }
        unobserve() {}
        disconnect() {}
      }
    )
    const viewport = new FakeVisualViewport()
    viewport.height = 874
    vi.stubGlobal('visualViewport', viewport)
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(874))
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const overlay = screen.getByRole('dialog')

    viewport.height = 402
    act(() => void window.dispatchEvent(new Event('resize')))
    rect.mockReturnValue(layoutRect(402))
    act(() => watched.forEach(([element, tell]) => element === overlay && tell()))
    expect(overlay.style.paddingBottom).toBe('0px')
  })

  it('stays as it is beside the keyboard of a phone on its side, which leaves no room for a card', () => {
    const viewport = new FakeVisualViewport()
    viewport.height = 154
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(402))

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    expect(screen.getByRole('dialog').style.paddingBottom).toBe('0px')
  })

  it.each([
    ['the keyboard goes', 402, 874, 437],
    ['the phone is turned', 874, 402, 77]
  ])('keeps its place under somebody who looks closer, until %s', (_, width, height, seen) => {
    const viewport = new FakeVisualViewport()
    const page = { width: 402, height: 874 }
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockImplementation(() => page.width)
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockImplementation(() => page.height)
    viewport.height = 505
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => layoutRect(page.height))
    const pinch = (rows: number) => {
      Object.assign(viewport, { width: page.width / 2, height: rows, scale: 2 })
      act(() => void viewport.dispatchEvent(new Event('resize')))
    }

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const overlay = screen.getByRole('dialog')
    pinch(252.5)
    expect(overlay.style.paddingBottom).toBe('369px')
    Object.assign(page, { width, height })
    pinch(seen)
    expect(overlay.style.paddingBottom).toBe('0px')
  })

  it('leaves a pinch-zoomed page alone', () => {
    const viewport = new FakeVisualViewport()
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(402)
    viewport.scale = 2
    viewport.width = 201
    viewport.height = 437
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(874))

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    expect(screen.getByRole('dialog').style.paddingBottom).toBe('0px')
  })
})

/** In the apps, Settings offers only what works there, and no address that reaches nothing. */
describe('SettingsPanel in the apps', () => {
  const inApp = () => vi.stubGlobal('Capacitor', { isNativePlatform: () => true, getPlatform: () => 'ios' })
  const providers = () =>
    [...(screen.getByLabelText('Replies come from') as HTMLSelectElement).options].map((option) => option.value)
  let saved: ReturnType<typeof LLMSettingsState.get>

  beforeEach(() => {
    saved = LLMSettingsState.get()
  })
  afterEach(() => {
    LLMSettingsState.set(saved)
    localStorage.clear()
  })

  // A reviewer has one address to paste. Its path prefix must survive the check, the save and a report.
  it('takes a pasted proxy address with a long path prefix, for health, chat and reports', async () => {
    inApp()
    LLMSettingsState.set({ ...saved, llm_provider: 'script' })
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ reachable: true }), { headers: { 'content-type': 'application/json' } })
    )
    vi.stubGlobal('fetch', fetchMock)
    const base = 'https://box.example/a/long/path/prefix/for/one/server'
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    await userEvent.selectOptions(screen.getByLabelText('Replies come from'), 'proxy')
    await userEvent.click(screen.getByLabelText('Proxy URL'))
    await userEvent.paste(` ${base}/api/chat/ `)
    await userEvent.click(screen.getByRole('button', { name: 'Check connection' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Chat: reachable'))
    expect(fetchMock).toHaveBeenCalledWith(`${base}/api/health`, expect.anything())

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(LLMSettingsState.get().proxy_url).toBe(`${base}/api/chat`)
    expect(reportDestination(LLMSettingsState.get())?.url).toBe(`${base}/api/report`)
  })

  it('leaves out the providers an app cannot use', () => {
    inApp()
    LLMSettingsState.set({ ...saved, llm_provider: 'proxy', proxy_url: '/api/chat' })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    expect(providers()).not.toContain('openai')
    expect(providers()).not.toContain('mlc')
    expect(providers()).toContain('script')
  })

  it('still shows a saved choice it no longer offers', () => {
    inApp()
    LLMSettingsState.set({ ...saved, llm_provider: 'openai' })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    expect(screen.getByLabelText('Replies come from')).toHaveValue('openai')
    expect(providers()).not.toContain('mlc')
  })

  it('lets a user return to the saved option before committing a provider change', async () => {
    inApp()
    LLMSettingsState.set({ ...saved, llm_provider: 'openai' })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const select = screen.getByLabelText('Replies come from')
    await userEvent.selectOptions(select, 'script')
    await userEvent.selectOptions(select, 'openai')
    expect(select).toHaveValue('openai')
    expect(providers()).not.toContain('mlc')
  })

  it('restores the same desktop model after saving a stop on the scripted tour', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {})
    LLMSettingsState.set({ ...saved, llm_provider: 'mlc', mlc_model: 'saved-local-model' })
    const view = render(<SettingsPanel isOpen onClose={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Replies come from'), 'script')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(readLocalOverrides()).toMatchObject({ llm_provider: 'script', mlc_model: 'saved-local-model' })
    view.unmount()
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    expect(screen.getByLabelText('Replies come from')).toHaveValue('script')
    await userEvent.selectOptions(screen.getByLabelText('Replies come from'), 'mlc')
    expect(screen.getByText(/Save and restart/)).toBeVisible()
    expect(screen.getByDisplayValue('saved-local-model')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(readLocalOverrides()).toMatchObject({ llm_provider: 'mlc', mlc_model: 'saved-local-model' })
  })

  it('keeps a new desktop install free of unsupported choices', () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {})
    LLMSettingsState.set({ ...saved, llm_provider: 'script' })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    expect(providers()).not.toContain('mlc')
    expect(providers()).not.toContain('openai')
  })

  it('does not enable a dormant WebLLM model in the mobile shell', () => {
    inApp()
    writeLocalOverrides({ mlc_model: 'saved-local-model' })
    LLMSettingsState.set({ ...saved, llm_provider: 'script' })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    expect(providers()).not.toContain('mlc')
  })

  it('starts the proxy address empty, not on a path inside the app', () => {
    inApp()
    LLMSettingsState.set({ ...saved, llm_provider: 'proxy', proxy_url: '/api/chat' })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    const address = screen.getByLabelText('Proxy URL')
    expect(address).toHaveValue('')
    expect(address).toHaveAttribute('placeholder', 'https://example.com/api/chat')
  })

  it('keeps the web build as it was', () => {
    LLMSettingsState.set({ ...saved, llm_provider: 'proxy', proxy_url: '/api/chat' })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)

    expect(providers()).toContain('openai')
    expect(screen.getByLabelText('Proxy URL')).toHaveValue('/api/chat')
  })
})
