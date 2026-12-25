import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSimpleStore } from '@hexafield/simple-store/react'
import {
  AudioLines,
  ChevronRight,
  DoorOpen,
  ExternalLink,
  Info,
  MonitorCog,
  Server,
  Settings as SettingsIcon,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserRound
} from 'lucide-react'
import { resolveAvatarSource } from '@ci-avatar/engine'

import {
  COMMON_OLLAMA_MODELS,
  defaultLLMConfig,
  type ActivationState,
  type LLMConfig,
  type LLMProvider
} from '../../services/llm/config/llmConfig'
import {
  askedByIOS,
  consentApplies,
  useConsentState,
  voiceDestination,
  withdrawConsent,
  type ConsentKind
} from '../../services/consent/remoteConsent'
import { isDesktopShell, isIOSShell, isNativeShell } from '../../config/nativeShell'
import { SUPPORT_URL } from '../../config/links'
import { openSafety } from '../../services/safety/aiNotice'
import { ConnectionStatusPanel } from '../common/ConnectionStatusPanel'
import { LicencesSheet } from '../common/LicencesSheet'
import { RocketboxCredits } from '../common/RocketboxCredits'
import { sheetButtonStyle, sheetPrimaryButtonStyle } from '../common/sheetStyles'
import { useModal, usePressBeside } from '../common/useModal'
import { LLMSettingsState, STTSettingsState, TTSSettingsState } from '../../config/settingsStore'
import {
  clearLocalOverrides,
  clearTTSLocalOverrides,
  readLocalOverrides,
  resolveLLMConfig,
  resolveTTSConfig,
  writeLocalOverrides,
  writeTTSLocalOverrides
} from '../../config/appConfigService'
import { loadRuntimeConfig } from '../../config/runtimeConfig'
import { AppConfigState, initialAppConfig, keepSwitches } from '../../app/appConfig'
import { requestsWebGPU, useHasWebGPU } from '../../utils/useHasWebGPU'
import { useXRLayout } from '../../utils/useXRLayout'
import { useVisibleViewportInsets } from '../../utils/useVisibleViewportInsets'
import { AvatarOptions } from '../scene/avatar/AvatarOptions'
import { CC0_AVATAR_SOURCES } from '../scene/avatar/cc0Avatars'
import { ORB_AVATAR_OPTIONS } from '../scene/avatar/orb/orbCatalog'
import {
  AVATAR_SELECTION_STORAGE_KEY,
  AvatarState,
  nobodyHere,
  setSelectedAvatarModel
} from '../scene/avatar/avatarState'
import { SCENES, sceneFor } from '../scene/environment/scenes'
import { openScene } from '../scene/environment/scenes/openScene'
import { GalleryRow } from '../gallery/Gallery'
import { CAST, characterFor, characterName } from '../../services/characters'
import { getActiveFacialRig } from '../../services/face/faceCompositorRegistry'
import { AccountSettings } from './AccountSettings'
import { AvatarPicker } from './AvatarPicker'
import { ErrorSharing } from './ErrorSharing'
import { MemoryHistorySection } from './MemoryHistorySection'
import { VoicePicker } from './VoicePicker'
import { PERSONALITY_OPTIONS } from '../../services/animation/config/personalityConfig'
import { PersonalitySettingsState, setPersonalityPreference } from '../../services/animation/personalityState'
import { hearVoice } from '../../services/tts/hearVoice'
import { defaultTTSConfig, MOBILE_STORE_BUILD, type TTSConfigOverrides } from '../../services/tts/ttsConfig'

/**
 * Server addresses and model names are identifiers, not prose. Without these, a phone keyboard
 * capitalises the first letter and "corrects" what it takes for a misspelling: on iOS it turned a word
 * in a host name, `ulmer`, into `ulcer`, and the connection check then failed with no hint why. The
 * chat box keeps the defaults.
 */
const identifierInputProps = {
  autoCapitalize: 'off',
  autoCorrect: 'off',
  autoComplete: 'off',
  spellCheck: false
} as const

/**
 * Pages the apps link to, which the shells open in the system browser. App Review wants the privacy
 * policy reachable inside the app (guideline 5.1.1(i)); the App Store listing names it and
 * SUPPORT_URL.
 */
const PRIVACY_POLICY_URL = 'https://ci.computer/privacy/companion-avatar'

/** A row of the About section: a full-width, thumb-sized link or button. */
const aboutRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '0.75rem',
  width: '100%',
  minHeight: '2.75rem',
  padding: 0,
  background: 'transparent',
  border: 'none',
  color: 'var(--card-foreground)',
  fontFamily: 'inherit',
  fontSize: '0.9rem',
  textAlign: 'left',
  textDecoration: 'none',
  cursor: 'pointer'
}

/** What the avatar box takes by name: every avatar, by its name in the catalog and by who it plays. */
const AVATAR_SOURCES: Readonly<Record<string, string>> = {
  ...AvatarOptions,
  ...ORB_AVATAR_OPTIONS,
  ...CC0_AVATAR_SOURCES,
  ...Object.fromEntries(CAST.map(({ name, source }) => [name, source]))
}

interface SettingsPanelProps {
  isOpen: boolean
  onClose: () => void
  activationState?: ActivationState
  onActivationStateChange?: (state: ActivationState) => void
}

/** A switch. The whole row takes the press, and a screen reader hears the hint after the name. */
function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange
}: {
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  const id = useId()
  return (
    <button
      type="button"
      role="switch"
      className="switch-row"
      aria-checked={checked}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-hint`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span>
        <span id={`${id}-name`}>{label}</span>
        <small id={`${id}-hint`}>{hint}</small>
      </span>
      <span className="switch" />
    </button>
  )
}

const sectionHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.4rem',
  fontSize: '0.72rem',
  fontWeight: 700,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--muted-foreground)',
  margin: '0.5rem 0 0.6rem',
  paddingTop: '0.9rem',
  borderTop: '0.0625rem solid var(--border)'
}

/** `plain` leaves out the line above it, where a box ends right there. */
const SectionHeader = ({ icon, plain, children }: { icon: ReactNode; plain?: boolean; children: ReactNode }) => (
  <h3 style={plain ? { ...sectionHeaderStyle, marginTop: 0, paddingTop: 0, borderTop: 'none' } : sectionHeaderStyle}>
    {icon}
    {children}
  </h3>
)

/** The settings that show at once. Save stores them, and Cancel goes back to what they were. */
const shownAtOnce = () => ({
  avatar: AvatarState.get(),
  personality: PersonalitySettingsState.get(),
  voice: TTSSettingsState.get(),
  switches: AppConfigState.get()
})

/** Nobody is chosen any more: the scene has its host back, and a scene without one the usual avatar. */
function forgetChosenAvatar() {
  AvatarState.set((now) => ({ ...now, selectedModel: openScene()?.host ?? AvatarOptions.Greg, failedModel: null }))
  try {
    localStorage.removeItem(AVATAR_SELECTION_STORAGE_KEY)
  } catch {
    // Nothing could have been stored, so there is nothing to clear.
  }
}

const PROVIDERS: { value: LLMProvider; label: string }[] = [
  { value: 'proxy', label: 'Proxy (recommended)' },
  { value: 'ollama', label: 'Ollama (direct)' },
  { value: 'openai', label: 'OpenAI-compatible' },
  { value: 'mlc', label: 'On-device (WebLLM)' },
  { value: 'script', label: 'Scripted replies (no server)' }
]

/**
 * New installs hide providers that require credentials or a restart. Keep the saved choice
 * available while editing. On desktop a previously configured local model can be reselected.
 */
const NOT_IN_APPS: ReadonlySet<LLMProvider> = new Set(['openai', 'mlc'])

/** What an allowed kind of data is called. */
const SHARED: Record<ConsentKind, string> = { chat: 'your chat', speech: 'replies to be spoken', audio: 'your voice' }

const sharingNoteStyle: React.CSSProperties = {
  fontSize: '0.78rem',
  lineHeight: 1.5,
  color: 'var(--muted-foreground)',
  margin: '0 0 0.75rem'
}

/**
 * A saved address as the form shows it. An app's default is a bare path on its own origin, which
 * reaches no server, so the field starts empty there.
 */
const shownUrl = (value: unknown): string => {
  const url = String(value ?? '')
  return isNativeShell() && !url.includes('://') && url.startsWith('/') ? '' : url
}

// Which config keys the URL/model inputs map to, per provider.
const FIELD_MAP: Record<LLMProvider, { urlKey?: keyof LLMConfig; modelKey?: keyof LLMConfig }> = {
  proxy: { urlKey: 'proxy_url', modelKey: 'proxy_model' },
  ollama: { urlKey: 'ollama_url', modelKey: 'ollama_model' },
  openai: { urlKey: 'openai_api_url', modelKey: 'openai_model' },
  mlc: { modelKey: 'mlc_model' },
  script: {}
}

/**
 * What the form changes of the connection. Only that is stored: the rest goes on following the server this page comes
 * from. An address keeps its path, minus a trailing slash, because the proxy answers /api/chat and not /api/chat/.
 */
function changesTo(settings: LLMConfig, provider: LLMProvider, url: string, model: string): Partial<LLMConfig> {
  const { urlKey, modelKey } = FIELD_MAP[provider]
  const patch: Partial<LLMConfig> = {}
  if (provider !== settings.llm_provider) patch.llm_provider = provider
  if (urlKey && url !== shownUrl(settings[urlKey])) patch[urlKey] = url.trim().replace(/\/+$/, '') as never
  if (modelKey && model !== String(settings[modelKey] ?? '')) patch[modelKey] = model.trim() as never
  return patch
}

export const SettingsPanel = ({ isOpen, onClose, activationState = 'unverified', onActivationStateChange }: SettingsPanelProps) => {
  const { isXR } = useXRLayout()
  // The rows of the overlay that the keyboard, or an iOS visual viewport left short after it,
  // hides. The overlay pads them away so the card, its footer included, fits what is visible.
  const overlayRef = useRef<HTMLDivElement>(null)
  const hiddenRows = useVisibleViewportInsets(overlayRef, isOpen)
  // Phone-width card: the footer has room for two buttons and a short link, not
  // a sentence. Matches the isMobile breakpoint used across the overlay.
  const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 768
  const [settings] = useSimpleStore(LLMSettingsState)
  const [appConfig] = useSimpleStore(AppConfigState)
  // Avatar selection. The shipping UI previously had none at all — the model was
  // a module constant — so a user could not change or supply an avatar, and the
  // engine's "any GLB/VRM" support was untestable by anyone but a developer.
  const [avatarState] = useSimpleStore(AvatarState)
  const [ttsSettings] = useSimpleStore(TTSSettingsState)
  const [personalitySettings] = useSimpleStore(PersonalitySettingsState)
  const [avatarUrlDraft, setAvatarUrlDraft] = useState('')
  // Whether the address box holds something that has not been tried yet.
  const avatarUrlTyped = useRef(false)
  const avatarUrlBox = useRef<HTMLInputElement>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([])
  const [localVoices, setLocalVoices] = useState<string[]>([])

  const showAvatar = (selectedModel: string) => {
    setAvatarError(null)
    avatarUrlTyped.current = false
    AvatarState.set((now) => ({ ...now, selectedModel, failedModel: null }))
  }
  /** Shows the avatar whose address or name is in the box. False when there is none like that, and the box says why. */
  const showTypedAvatar = (): boolean => {
    const { ok, url, message } = resolveAvatarSource(avatarUrlDraft, AVATAR_SOURCES)
    if (ok && url) showAvatar(url)
    else setAvatarError(message ?? 'Could not load that avatar.')
    return ok
  }

  const before = useRef<ReturnType<typeof shownAtOnce>>(undefined)
  const voiceChanges = useRef<TTSConfigOverrides[]>([])
  useEffect(() => {
    if (!isOpen) return
    before.current = shownAtOnce()
    voiceChanges.current = []
    avatarUrlTyped.current = false
    setAvatarUrlDraft('')
    setAvatarError(null)
  }, [isOpen])

  /** Stores what has been changed and shows already. */
  const keep = useCallback(() => {
    const { selectedModel } = AvatarState.get()
    const { selected } = PersonalitySettingsState.get()
    if (selectedModel !== before.current?.avatar.selectedModel) setSelectedAvatarModel(selectedModel)
    if (selected !== before.current?.personality.selected) setPersonalityPreference(selected)
    for (const change of voiceChanges.current) writeTTSLocalOverrides(change)
    if (AppConfigState.get() !== before.current?.switches) keepSwitches()
    before.current = shownAtOnce()
    voiceChanges.current = []
  }, [])

  const cancel = useCallback(() => {
    const was = before.current
    if (was) {
      const { selectedModel, failedModel } = was.avatar
      AvatarState.set((now) => ({ ...now, selectedModel, failedModel }))
      PersonalitySettingsState.set(was.personality)
      TTSSettingsState.set(was.voice)
      // The microphone is not a setting. It may have gone off meanwhile, and stays off.
      AppConfigState.set((now) => ({ ...was.switches, microphone: now.microphone }))
    }
    onClose()
  }, [onClose])
  useModal(overlayRef, cancel, isOpen)
  const pressBeside = usePressBeside(cancel)

  const updateTTSSettings = useCallback((patch: TTSConfigOverrides) => {
    if (MOBILE_STORE_BUILD && patch.mode === 'local') return
    const previous = TTSSettingsState.get()
    TTSSettingsState.set({
      ...previous,
      ...patch,
      pocketTts: patch.pocketTts
        ? { ...defaultTTSConfig.pocketTts!, ...previous.pocketTts, ...patch.pocketTts }
        : previous.pocketTts
    })
    voiceChanges.current.push(patch)
  }, [])

  useEffect(() => {
    if (!isOpen || ttsSettings.mode !== 'browser' || typeof window === 'undefined' || !window.speechSynthesis) {
      setBrowserVoices([])
      return
    }
    const synth = window.speechSynthesis
    const refreshVoices = () => setBrowserVoices(synth.getVoices())
    refreshVoices()
    synth.addEventListener('voiceschanged', refreshVoices)
    return () => synth.removeEventListener('voiceschanged', refreshVoices)
  }, [isOpen, ttsSettings.mode])

  useEffect(() => {
    if (!isOpen || ttsSettings.mode !== 'local' || MOBILE_STORE_BUILD) return
    let active = true
    void import('@diffusionstudio/vits-web')
      .then(({ PATH_MAP }) => {
        if (active) setLocalVoices(Object.keys(PATH_MAP).sort())
      })
      .catch(() => {
        if (active) setLocalVoices([])
      })
    return () => {
      active = false
    }
  }, [isOpen, ttsSettings.mode])

  const hasWebGPU = useHasWebGPU()
  const { grants } = useConsentState()
  const [sttSettings] = useSimpleStore(STTSettingsState)
  // Voice that goes to Apple is not in the list below: iOS asks about it and keeps the answer.
  const voice = voiceDestination(sttSettings.remote)
  const voiceIsAskedByIOS = voice !== null && askedByIOS(voice.id)
  const [showLicences, setShowLicences] = useState(false)

  const [provider, setProvider] = useState<LLMProvider>(settings.llm_provider ?? 'proxy')
  const [url, setUrl] = useState('')
  const [model, setModel] = useState('')

  const fields = FIELD_MAP[provider]

  // Settings opens on its fields, not on a licence list left open when it was last closed.
  useEffect(() => {
    if (!isOpen) setShowLicences(false)
  }, [isOpen])

  // Re-hydrate the form whenever it opens or the resolved settings change.
  useEffect(() => {
    if (!isOpen) return
    const p = settings.llm_provider ?? 'proxy'
    setProvider(p)
    const map = FIELD_MAP[p]
    setUrl(map.urlKey ? shownUrl(settings[map.urlKey]) : '')
    setModel(map.modelKey ? String(settings[map.modelKey] ?? '') : '')
  }, [isOpen, settings])

  // When provider changes in the form, reflect that provider's current values.
  const onProviderChange = useCallback(
    (next: LLMProvider) => {
      setProvider(next)
      const map = FIELD_MAP[next]
      setUrl(map.urlKey ? shownUrl(settings[map.urlKey]) : '')
      setModel(map.modelKey ? String(settings[map.modelKey] ?? '') : '')
    },
    [settings]
  )

  const changes = changesTo(settings, provider, url, model)
  const connectionChanged = Object.keys(changes).length > 0

  const handleSave = () => {
    if (avatarUrlTyped.current && avatarUrlDraft.trim() && !showTypedAvatar()) {
      avatarUrlBox.current?.focus()
      return
    }
    keep()
    if (connectionChanged) {
      // Preserve the existing model when a desktop user leaves WebLLM to try the tour.
      if (isDesktopShell() && settings.llm_provider === 'mlc' && provider !== 'mlc' && settings.mlc_model) {
        changes.mlc_model = settings.mlc_model
      }
      writeLocalOverrides(changes)
      LLMSettingsState.set((prev) => ({ ...prev, ...changes }))
    }
    onClose()
  }

  const handleReset = useCallback(async () => {
    clearLocalOverrides()
    clearTTSLocalOverrides()
    const runtime = await loadRuntimeConfig()
    LLMSettingsState.set(resolveLLMConfig(runtime, {}))
    TTSSettingsState.set(resolveTTSConfig(runtime, {}))
    setPersonalityPreference('friendly')
    AppConfigState.set((now) => ({ ...initialAppConfig, microphone: now.microphone }))
    keepSwitches()
    forgetChosenAvatar()
    onClose()
  }, [onClose])

  const modelOptions = useMemo(() => COMMON_OLLAMA_MODELS, [])

  if (!isOpen) return null

  const facialRig = getActiveFacialRig()
  const openId = sceneFor(openScene()?.id).id
  const localModel = isDesktopShell() ? readLocalOverrides()?.mlc_model : undefined
  const canRestoreLocal =
    isDesktopShell() &&
    (defaultLLMConfig.llm_provider === 'mlc' || (typeof localModel === 'string' && localModel.trim().length > 0))

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: isXR ? '0.95rem' : '0.8rem',
    fontWeight: 600,
    marginBottom: '0.35rem',
    color: 'var(--muted-foreground)'
  }
  const inputStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: isXR ? '0.75rem' : '0.55rem 0.7rem',
    borderRadius: 'var(--radius-md)',
    border: '0.0625rem solid var(--input)',
    background: 'var(--popover)',
    color: 'var(--popover-foreground)',
    minHeight: '2.75rem',
    // An iPhone zooms in on a field with smaller letters when it is tapped, and the whole app stays like that.
    fontSize: '1rem',
    fontFamily: 'inherit'
  }
  const xrButtonStyle: React.CSSProperties = isXR ? { padding: '0.7rem 1.2rem', fontSize: '1rem' } : {}
  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      tabIndex={-1}
      style={{
        // The whole window, with the gallery that stands beside the avatar.
        position: 'fixed',
        inset: 0,
        outline: 'none',
        // Centre the card in the visible part only (see useVisibleViewportInsets). With
        // border-box, the card's `maxHeight: calc(100% - 2rem)` is then measured against
        // that part too, so Save and Cancel stay on screen.
        boxSizing: 'border-box',
        paddingTop: hiddenRows?.top ?? 0,
        paddingBottom: hiddenRows?.bottom ?? 0,
        zIndex: 1300,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(4, 22, 32, 0.6)',
        backdropFilter: 'blur(6px)'
      }}
      {...pressBeside}
    >
      <div
        className="sheet"
        style={{
          // border-box so maxWidth/maxHeight bound the RENDERED card. With the
          // default content-box the 2.8rem of padding sat outside `width`, so a
          // 24rem card actually drew 26.9rem and blew past both caps: on a
          // 360x640 phone it clipped its own title row and Save/Cancel row off
          // the top and bottom of the screen (measured 708px in a 640px
          // viewport), leaving Save unreachable.
          boxSizing: 'border-box',
          width: isXR ? '30rem' : '24rem',
          maxWidth: '92vw',
          // Never taller than the surface it floats on; scroll the overflow
          // instead of clipping it. Centred, so leaving out both safe areas keeps
          // the title clear of an iPhone's status bar and the footer of its home bar.
          maxHeight: 'calc(100% - 2rem - env(safe-area-inset-top) - env(safe-area-inset-bottom))',
          // Header / scrolling body / pinned footer. Scrolling the WHOLE card
          // kept Save reachable but not visible: on a 360x640 phone the card
          // filled the screen, the fold landed mid-sentence in the Graphics
          // section, and the only thing telling you Save existed was a
          // scrollbar. A settings dialog whose commit button is below the fold
          // is a dialog people abandon. The two rows that matter — what this is
          // and how to leave it — now stay put and only the fields move.
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          // Tighter on a low page, so that more than a line of the fields is in view at 300 % zoom.
          padding: isXR ? '1.75rem' : 'min(1.4rem, 4vh)',
          borderRadius: 'var(--radius-xl)',
          background: 'var(--xr-glass-bg)',
          border: '0.0625rem solid var(--xr-glass-border)',
          backdropFilter: 'blur(var(--xr-glass-blur))',
          boxShadow: 'var(--xr-elevation)',
          color: 'var(--card-foreground)'
        }}
      >
        <h2
          id="settings-title"
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: isXR ? '1.35rem' : '1.15rem',
            fontWeight: 700,
            margin: '0 0 min(1rem, 2.5vh)'
          }}
        >
          <SettingsIcon size={isXR ? 22 : 18} aria-hidden />
          Settings
        </h2>

        <div
          style={{
            // The only part that scrolls. `minHeight: 0` is what lets a flex
            // child actually shrink below its content height instead of pushing
            // the footer off the card.
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: 'auto',
            // Room for the footer's top rule without the last field touching it.
            paddingRight: '0.15rem'
          }}
        >
          <AccountSettings isXR={isXR} />
          <ErrorSharing />
          <MemoryHistorySection isXR={isXR} />
          {/* Near the account, whose sign-in the privacy policy covers too. */}
          <section aria-label="About" style={{ marginBottom: '1rem' }}>
            <SectionHeader plain icon={<Info size={13} aria-hidden />}>
              About
            </SectionHeader>
            <button type="button" onClick={openSafety} style={aboutRowStyle}>
              AI and your safety
              <ChevronRight size={15} aria-hidden />
            </button>
            {isNativeShell() && (
              <>
                <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" style={aboutRowStyle}>
                  Privacy Policy
                  <ExternalLink size={15} aria-hidden />
                </a>
                <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" style={aboutRowStyle}>
                  Support
                  <ExternalLink size={15} aria-hidden />
                </a>
              </>
            )}
            {/* Only the iOS build writes these files into the app (apps/mobile sync:ios). */}
            {isIOSShell() && (
              <button type="button" onClick={() => setShowLicences(true)} style={aboutRowStyle}>
                Licences and notices
                <ChevronRight size={15} aria-hidden />
              </button>
            )}
          </section>
        <SectionHeader plain icon={<Server size={13} aria-hidden />}>
          Connection
        </SectionHeader>

        <div style={{ marginBottom: '0.9rem' }}>
          <label style={labelStyle} htmlFor="settings-provider">
            Replies come from
          </label>
          <select
            id="settings-provider"
            value={provider}
            onChange={(e) => onProviderChange(e.target.value as LLMProvider)}
            style={inputStyle}
          >
            {PROVIDERS.filter(
              (p) =>
                !isNativeShell() ||
                !NOT_IN_APPS.has(p.value) ||
                p.value === settings.llm_provider ||
                (p.value === 'mlc' && canRestoreLocal)
            ).map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          {isDesktopShell() && provider === 'mlc' && settings.llm_provider !== 'mlc' && (
            <p role="note">
              Save and restart the app to load this model. WebLLM requires WebGPU and may download model files.
            </p>
          )}
        </div>

        {fields.urlKey && (
          <div style={{ marginBottom: '0.9rem' }}>
            <label style={labelStyle} htmlFor="settings-url">
              {provider === 'proxy' ? 'Proxy URL' : 'Server URL'}
            </label>
            <input
              id="settings-url"
              type="text"
              inputMode="url"
              {...identifierInputProps}
              value={url}
              placeholder={
                isNativeShell()
                  ? provider === 'proxy'
                    ? 'https://example.com/api/chat'
                    : 'https://example.com'
                  : provider === 'proxy'
                    ? '/api/chat'
                    : 'http://localhost:11434'
              }
              onChange={(e) => setUrl(e.target.value)}
              style={inputStyle}
            />
          </div>
        )}

        {fields.modelKey && (
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={labelStyle} htmlFor="settings-model">
              Model
            </label>
            <input
              id="settings-model"
              type="text"
              {...identifierInputProps}
              list="settings-model-options"
              value={model}
              placeholder={String(defaultLLMConfig[fields.modelKey] ?? '')}
              onChange={(e) => setModel(e.target.value)}
              style={inputStyle}
            />
            <datalist id="settings-model-options">
              {modelOptions.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
        )}

        <div style={{ marginBottom: '1.25rem' }}>
          {/* Checks what the form shows, saved or not, so a server can be tried before it is saved. */}
          <ConnectionStatusPanel
            key={`${provider} ${url} ${model}`}
            activationState={activationState}
            provider={provider}
            target={{ url, model }}
            onActivationStateChange={onActivationStateChange}
          />
        </div>

        {consentApplies() && (
          <>
            <SectionHeader icon={<ShieldCheck size={13} aria-hidden />}>Sharing</SectionHeader>
            {grants.length === 0 ? (
              <p style={sharingNoteStyle}>
                {voiceIsAskedByIOS
                  ? 'Nothing you type or say is sent to a server until you allow it.'
                  : 'Nothing you type or say is shared. The app asks before it sends anything to a server or to a speech service.'}
              </p>
            ) : (
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 0.75rem' }}>
                {grants.map((grant) => (
                  <li
                    key={grant.id}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', padding: '0.35rem 0' }}
                  >
                    <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                      <div style={{ fontSize: '0.9rem', color: 'var(--card-foreground)' }}>{grant.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--muted-foreground)' }}>
                        Allowed: {grant.kinds.map((kind) => SHARED[kind]).join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Withdraw sharing with ${grant.name}`}
                      onClick={() => withdrawConsent(grant.id)}
                      style={{ ...sheetButtonStyle, flexShrink: 0 }}
                    >
                      Withdraw
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {voiceIsAskedByIOS && (
              <p style={sharingNoteStyle}>
                Voice input uses iOS speech recognition, which can send your audio to Apple. iOS asks you before the
                first use. You can turn it off in your device’s Settings, under Privacy &amp; Security, Speech
                Recognition.
              </p>
            )}
          </>
        )}

        <SectionHeader icon={<SlidersHorizontal size={13} aria-hidden />}>Talking</SectionHeader>
        <ToggleRow
          label="Interrupt by speaking"
          hint="The avatar stops when you start to speak"
          checked={appConfig.bargeInEnabled}
          onChange={(v) => AppConfigState.set((prev) => ({ ...prev, bargeInEnabled: v }))}
        />
        <ToggleRow
          label="Send when you pause"
          hint="What you say is sent by itself. When this is off, it waits in the message box"
          checked={appConfig.autoSubmitEnabled}
          onChange={(v) => AppConfigState.set((prev) => ({ ...prev, autoSubmitEnabled: v }))}
        />

        <SectionHeader icon={<DoorOpen size={13} aria-hidden />}>Scene</SectionHeader>
        <ul className="settings-scenes">
          {SCENES.map(({ id, title, label, host }) => (
            <li key={id}>
              <a href={'?env=' + id} aria-current={id === openId ? 'page' : undefined} onClick={keep}>
                {host ? `${title ?? label} with ${characterName(host)}` : (title ?? label)}
              </a>
            </li>
          ))}
        </ul>
        <p style={sharingNoteStyle}>
          Opening a scene starts a new conversation.
          {connectionChanged && ' Save the changed connection first.'}
        </p>
        <GalleryRow
          style={aboutRowStyle}
          onOpen={() => {
            keep()
            onClose()
          }}
        />

        <SectionHeader icon={<UserRound size={13} aria-hidden />}>Avatar</SectionHeader>
        <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
          <AvatarPicker
            current={avatarState.selectedModel}
            host={characterName(openScene()?.host)}
            onChoose={(source) => {
              setAvatarUrlDraft('')
              showAvatar(source)
            }}
          />
          <RocketboxCredits />

          <label style={labelStyle} htmlFor="settings-avatar-url">
            Custom avatar URL
          </label>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              ref={avatarUrlBox}
              id="settings-avatar-url"
              inputMode="url"
              enterKeyHint="go"
              {...identifierInputProps}
              style={inputStyle}
              placeholder="https://example.com/avatar.vrm, or a .glb"
              value={avatarUrlDraft}
              onChange={(e) => {
                avatarUrlTyped.current = true
                setAvatarUrlDraft(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') showTypedAvatar()
              }}
            />
            <button
              type="button"
              disabled={!avatarUrlDraft.trim()}
              onClick={showTypedAvatar}
              style={{ ...sheetButtonStyle, flexShrink: 0, opacity: avatarUrlDraft.trim() ? 1 : 0.5 }}
            >
              Show it
            </button>
          </div>
          {(avatarError || (avatarState.failedModel && !nobodyHere(avatarState))) && (
            <div role="alert" style={{ fontSize: 11, color: 'var(--destructive, #f87171)', overflowWrap: 'anywhere' }}>
              {avatarError ?? `Could not load ${avatarState.failedModel}, so the default avatar is shown.`}
            </div>
          )}
          {facialRig?.tier === 'none' && (
            <p style={{ ...sharingNoteStyle, margin: 0 }}>This avatar’s face cannot move, only its body.</p>
          )}
        </div>

        <SectionHeader icon={<Sparkles size={13} aria-hidden />}>Personality</SectionHeader>
        <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
          <label style={labelStyle} htmlFor="settings-personality">Conversation and motion style</label>
          <select
            id="settings-personality"
            style={inputStyle}
            value={personalitySettings.selected}
            onChange={(event) => PersonalitySettingsState.set({ selected: event.target.value })}
          >
            {PERSONALITY_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label} — {option.description}</option>
            ))}
          </select>
          <p style={{ ...sharingNoteStyle, margin: 0 }}>
            How the avatar holds itself and, with a model behind it, how it answers.
          </p>
        </div>

        <SectionHeader icon={<AudioLines size={13} aria-hidden />}>Voice</SectionHeader>
        <VoicePicker
          settings={ttsSettings}
          onChange={updateTTSSettings}
          character={characterFor(avatarState.selectedModel)}
          deviceVoices={browserVoices}
          piperVoices={localVoices}
          hear={hearVoice}
          isXR={isXR}
        />

        {requestsWebGPU() && (
          <>
            <SectionHeader icon={<MonitorCog size={13} aria-hidden />}>Graphics</SectionHeader>
            <ToggleRow
              label="Faster graphics (WebGPU)"
              hint={hasWebGPU ? 'Turn it off if anything looks wrong' : 'Not supported on this device'}
              checked={appConfig.webGPUEnabled}
              disabled={!hasWebGPU}
              onChange={(v) => AppConfigState.set((prev) => ({ ...prev, webGPUEnabled: v }))}
            />
          </>
        )}

        </div>

        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            gap: '0.6rem',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 'min(1rem, 2.5vh)',
            paddingTop: 'min(1rem, 2.5vh)',
            borderTop: '0.0625rem solid var(--border)'
          }}
        >
          <button
            type="button"
            aria-label="Reset to defaults"
            onClick={handleReset}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--muted-foreground)',
              fontSize: isXR ? '0.95rem' : '0.85rem',
              cursor: 'pointer',
              textDecoration: 'underline',
              minWidth: '2.75rem',
              minHeight: '2.75rem',
              padding: '0.4rem 0',
              // "Reset to defaults" + Cancel + Save is about 5 px wider than a
              // 360 px card's footer, so it broke across two lines under the
              // buttons. Never wrap; drop to the short label on a narrow card.
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
          >
            {isNarrow ? 'Reset' : 'Reset to defaults'}
          </button>

          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button type="button" onClick={cancel} style={{ ...sheetButtonStyle, ...xrButtonStyle }}>
              Cancel
            </button>
            <button type="button" onClick={handleSave} style={{ ...sheetPrimaryButtonStyle, ...xrButtonStyle }}>
              Save
            </button>
          </div>
        </div>
      </div>
      {showLicences && <LicencesSheet onClose={() => setShowLicences(false)} />}
    </div>
  )
}
