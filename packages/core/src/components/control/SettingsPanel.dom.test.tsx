import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { SettingsPanel } from './SettingsPanel'
import { AvatarState, AVATAR_SELECTION_STORAGE_KEY } from '../scene/avatar/avatarState'
import { LLMSettingsState, TTSSettingsState } from '../../config/settingsStore'
import { readLocalOverrides, TTS_OVERRIDES_KEY, writeLocalOverrides } from '../../config/appConfigService'
import { reportDestination } from '../../services/report/reportReply'
import { PersonalitySettingsState } from '../../services/animation/personalityState'
import { PERSONALITY_STORAGE_KEY } from '../../services/animation/personalityState'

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

    // The dialog's own default LLM provider is 'script' (no live backend by
    // design — see the 'demo mode' test below), so exercising the real health
    // fetch means picking a live provider first, same as a user would.
    await userEvent.selectOptions(screen.getByLabelText('LLM provider'), 'proxy')
    screen.getByRole('button', { name: 'Check connection' }).click()

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Chat is connected. Server speech is unavailable. Device voices can still work.')
    )
    expect(screen.getByRole('status')).toHaveTextContent('Chat: reachable')
    expect(screen.getByRole('status')).toHaveTextContent('Memory: not configured')
    expect(screen.getByRole('status')).toHaveTextContent('TTS: unreachable')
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
    await userEvent.selectOptions(screen.getByLabelText('LLM provider'), 'proxy')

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

  it('describes limited face rigs without changing the selection identifiers', () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const select = screen.getByLabelText('Character') as HTMLSelectElement
    const labels = Object.fromEntries([...select.options].map((option) => [option.value, option.text]))
    for (const name of ['Maya', 'Scout']) expect(labels[name]).toBe(name + ' · body motion only')
    expect(labels.Erik).toBe('Erik · basic mouth motion')
    for (const name of ['Liam', 'Liam CES', 'Brit']) expect(labels[name]).toBe(name)
    expect(labels['Rocketbox Female 07']).toBe('Rocketbox Female 07')
  })

  it('offers the Green Orb in the Character list, and choosing it selects the orb', async () => {
    const before = AvatarState.get().selectedModel
    try {
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      const character = screen.getByLabelText('Character') as HTMLSelectElement
      expect([...character.options].map((option) => option.value)).toContain('Green Orb')

      await userEvent.selectOptions(character, 'Green Orb')
      expect(AvatarState.get().selectedModel).toBe('orb:green')
      expect(character.value).toBe('Green Orb')
    } finally {
      act(() => AvatarState.set((state) => ({ ...state, selectedModel: before })))
    }
  })

  it('offers online CC0 avatars in the Character list and remembers the chosen source', async () => {
    const before = AvatarState.get().selectedModel
    try {
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      const character = screen.getByLabelText('Character') as HTMLSelectElement
      await userEvent.selectOptions(character, 'osa: Devil')
      expect(AvatarState.get().selectedModel).toBe('https://arweave.net/gfVzs1oH_aPaHVxpQK86HT_rqzyrFPOUKUrDJ30yprs')
      expect(localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)).toBe(AvatarState.get().selectedModel)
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

      await userEvent.selectOptions(screen.getByLabelText('Character') as HTMLSelectElement, 'Green Orb')
      expect(AvatarState.get().failedModel).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      act(() => AvatarState.set(before))
      localStorage.removeItem(AVATAR_SELECTION_STORAGE_KEY)
    }
  })

  it('lists the Mixamo asset once under its catalog name', () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const character = screen.getByLabelText('Character') as HTMLSelectElement
    const builtIn = [...character.querySelectorAll('optgroup[label="Built-in GLB and VRM"] option')]
    expect(builtIn.filter((option) => option.textContent === 'RPM Mixamo T-Pose')).toHaveLength(1)
    expect(builtIn).toHaveLength(24)
  })

  it('saves a selected conversation personality for animation and LLM guidance', async () => {
    const before = PersonalitySettingsState.get().selected
    try {
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      await userEvent.selectOptions(screen.getByLabelText('Conversation and motion style'), 'energetic')
      expect(PersonalitySettingsState.get().selected).toBe('energetic')
      expect(localStorage.getItem(PERSONALITY_STORAGE_KEY)).toBe('energetic')
    } finally {
      act(() => PersonalitySettingsState.set({ selected: before }))
      localStorage.removeItem(PERSONALITY_STORAGE_KEY)
    }
  })

  it('offers common OpenAI-compatible voice IDs while keeping arbitrary backend IDs editable', async () => {
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Speech engine'), 'remote')
    const input = screen.getByLabelText('Backend voice ID (optional)') as HTMLInputElement
    expect(input.getAttribute('list')).toBe('settings-openai-tts-voice-suggestions')
    expect(document.querySelector('#settings-openai-tts-voice-suggestions option[value="coral"]')).toBeTruthy()
    await userEvent.clear(input)
    await userEvent.type(input, 'custom-server-voice')
    expect(input.value).toBe('custom-server-voice')
  })

  it('shows installed device voices and saves the selected browser voice URI', async () => {
    const original = TTSSettingsState.get()
    const voice = {
      name: 'Samantha',
      lang: 'en-US',
      voiceURI: 'com.apple.voice.samantha',
      default: false,
      localService: true
    } as SpeechSynthesisVoice
    const synth = new EventTarget() as SpeechSynthesis
    Object.assign(synth, { getVoices: () => [voice] })
    vi.stubGlobal('speechSynthesis', synth)

    try {
      TTSSettingsState.set({ ...original, mode: 'browser', voice: '' })
      render(<SettingsPanel isOpen onClose={vi.fn()} />)
      await userEvent.selectOptions(screen.getByLabelText('Device voice'), 'com.apple.voice.samantha')
      expect(TTSSettingsState.get().voice).toBe('com.apple.voice.samantha')
      expect(JSON.parse(localStorage.getItem(TTS_OVERRIDES_KEY) ?? '{}')).toMatchObject({ voice: 'com.apple.voice.samantha' })
    } finally {
      act(() => TTSSettingsState.set(original))
      localStorage.removeItem(TTS_OVERRIDES_KEY)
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
    scale = 1
  }

  function layoutRect(height: number): DOMRect {
    return { top: 0, bottom: height, left: 0, right: 402, height, width: 402, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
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
    viewport.height = 600
    vi.stubGlobal('visualViewport', viewport)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(layoutRect(874))

    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const overlay = screen.getByRole('dialog')
    expect(overlay.style.paddingTop).toBe('40px')
    expect(overlay.style.paddingBottom).toBe('234px')
  })

  it('leaves a pinch-zoomed page alone', () => {
    const viewport = new FakeVisualViewport()
    viewport.scale = 2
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
    [...(screen.getByLabelText('LLM provider') as HTMLSelectElement).options].map((option) => option.value)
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

    await userEvent.selectOptions(screen.getByLabelText('LLM provider'), 'proxy')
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

    expect(screen.getByLabelText('LLM provider')).toHaveValue('openai')
    expect(providers()).not.toContain('mlc')
  })

  it('lets a user return to the saved option before committing a provider change', async () => {
    inApp()
    LLMSettingsState.set({ ...saved, llm_provider: 'openai' })
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    const select = screen.getByLabelText('LLM provider')
    await userEvent.selectOptions(select, 'script')
    await userEvent.selectOptions(select, 'openai')
    expect(select).toHaveValue('openai')
    expect(providers()).not.toContain('mlc')
  })

  it('restores the same desktop model after saving a stop on the scripted tour', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {})
    LLMSettingsState.set({ ...saved, llm_provider: 'mlc', mlc_model: 'saved-local-model' })
    const view = render(<SettingsPanel isOpen onClose={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('LLM provider'), 'script')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(readLocalOverrides()).toMatchObject({ llm_provider: 'script', mlc_model: 'saved-local-model' })
    view.unmount()
    render(<SettingsPanel isOpen onClose={vi.fn()} />)
    expect(screen.getByLabelText('LLM provider')).toHaveValue('script')
    await userEvent.selectOptions(screen.getByLabelText('LLM provider'), 'mlc')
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
