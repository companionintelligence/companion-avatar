import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSimpleStore } from '@hexafield/simple-store/react'
import {
  AudioLines,
  ChevronRight,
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
import { useConnectionCheck } from '../../services/connection/useConnectionCheck'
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
import { ConnectionStatusPanel } from '../common/ConnectionStatusPanel'
import { LicencesSheet } from '../common/LicencesSheet'
import { RocketboxCredits } from '../common/RocketboxCredits'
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
import { AppConfigState } from '../../app/appConfig'
import { useHasWebGPU } from '../../utils/useHasWebGPU'
import { useXRLayout } from '../../utils/useXRLayout'
import { useVisibleViewportInsets } from '../../utils/useVisibleViewportInsets'
import { AvatarOptions, isRocketboxAvatar } from '../scene/avatar/AvatarOptions'
import { CC0_AVATAR_SOURCES } from '../scene/avatar/cc0Avatars'
import { ORB_AVATAR_OPTIONS } from '../scene/avatar/orb/orbCatalog'
import { AvatarState } from '../scene/avatar/avatarState'
import { setSelectedAvatarModel } from '../scene/avatar/avatarState'
import { getActiveFacialRig } from '../../services/face/faceCompositorRegistry'
import { AccountSettings } from './AccountSettings'
import { ErrorSharing } from './ErrorSharing'
import { MemoryHistorySection } from './MemoryHistorySection'
import { PERSONALITY_OPTIONS } from '../../services/animation/config/personalityConfig'
import { PersonalitySettingsState, setPersonalityPreference } from '../../services/animation/personalityState'
import { defaultTTSConfig, MOBILE_STORE_BUILD, type TTSConfigOverrides, type TTSMode } from '../../services/tts/ttsConfig'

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

// The VRM0 files below declare preset names without binding them. Erik's mesh has a few face shapes, which vrmPrepare.ts binds
// and which move little. The other two have none that fit.
const faceLimitations: Readonly<Record<string, string>> = {
  Scout: 'body motion only',
  Maya: 'body motion only',
  Erik: 'basic mouth motion'
}

const PICKER_MODEL_AVATARS: Readonly<Record<string, string>> = AvatarOptions
/** The Rocketbox avatars have a group of their own in the Character list, with their credit under it. */
const ROCKETBOX_MODEL_KEYS = Object.keys(PICKER_MODEL_AVATARS).filter((key) => isRocketboxAvatar(PICKER_MODEL_AVATARS[key]))
const BUILT_IN_MODEL_KEYS = Object.keys(PICKER_MODEL_AVATARS).filter((key) => !isRocketboxAvatar(PICKER_MODEL_AVATARS[key]))
/** The avatars the Character list offers: unique model assets, drawn orbs, and online CC0 models. */
const PICKER_AVATARS: Readonly<Record<string, string>> = {
  ...PICKER_MODEL_AVATARS,
  ...ORB_AVATAR_OPTIONS,
  ...CC0_AVATAR_SOURCES
}
const AVATAR_KEYS = Object.keys(PICKER_AVATARS)
/** What the avatar box accepts by name: the Character list, and CC0 avatars that are fetched when they are chosen. */
const AVATAR_SOURCES = { ...PICKER_AVATARS, ...CC0_AVATAR_SOURCES }
const ALL_TTS_MODES: { value: TTSMode; label: string; hint: string }[] = [
  { value: 'browser', label: 'Device voice', hint: 'Uses voices installed on this device.' },
  { value: 'local', label: 'Local neural voice', hint: 'Downloads the selected Piper voice on first use.' },
  { value: 'remote', label: 'Remote voice service', hint: 'Uses the configured speech backend.' },
  { value: 'headtts', label: 'HeadTTS', hint: 'Uses a configured HeadTTS backend and its optional voice ID.' },
  { value: 'pocket', label: 'Pocket TTS', hint: 'Uses the configured Pocket TTS server.' }
]
const TTS_MODES = MOBILE_STORE_BUILD
  ? ALL_TTS_MODES.filter((mode) => mode.value !== 'local')
  : ALL_TTS_MODES
const OPENAI_TTS_VOICE_SUGGESTIONS = ['alloy', 'ash', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer']
const POCKET_VOICES = ['marius', 'javert', 'jean', 'alba', 'fantine', 'cosette', 'eponine', 'azelma']

interface SettingsPanelProps {
  isOpen: boolean
  onClose: () => void
  activationState?: ActivationState
  onActivationStateChange?: (state: ActivationState) => void
}

/** A labeled on/off switch row, token-styled. */
function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange
}: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        padding: '0.5rem 0',
        opacity: disabled ? 0.5 : 1
      }}
    >
      <div>
        <div style={{ fontSize: '0.9rem', color: 'var(--card-foreground)' }}>{label}</div>
        {hint && <div style={{ fontSize: '0.75rem', color: 'var(--muted-foreground)' }}>{hint}</div>}
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        style={{
          flex: '0 0 auto',
          width: '2.75rem',
          height: '1.5rem',
          borderRadius: '999px',
          border: '0.0625rem solid var(--border)',
          background: checked ? 'var(--primary)' : 'var(--muted)',
          position: 'relative',
          cursor: disabled ? 'not-allowed' : 'pointer',
          transition: 'background 0.15s ease',
          padding: 0
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: '0.125rem',
            left: checked ? '1.375rem' : '0.125rem',
            width: '1.125rem',
            height: '1.125rem',
            borderRadius: '50%',
            background: checked ? 'var(--primary-foreground)' : 'var(--card-foreground)',
            transition: 'left 0.15s ease'
          }}
        />
      </button>
    </div>
  )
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
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([])
  const [localVoices, setLocalVoices] = useState<string[]>([])
  const facialRig = getActiveFacialRig()
  const avatarLabel =
    AVATAR_KEYS.find((key) => PICKER_AVATARS[key] === avatarState.selectedModel) ??
    'custom'

  const applyAvatar = useCallback((input: string) => {
    const resolved = resolveAvatarSource(input, AVATAR_SOURCES)
    if (!resolved.ok || !resolved.url) {
      setAvatarError(resolved.message ?? 'Could not load that avatar.')
      return
    }
    setAvatarError(null)
    setSelectedAvatarModel(resolved.url!)
  }, [])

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
    writeTTSLocalOverrides(patch)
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

  const hasWebGPU = useHasWebGPU(isOpen)
  const { grants } = useConsentState()
  const [sttSettings] = useSimpleStore(STTSettingsState)
  // Voice that goes to Apple is not in the list below: iOS asks about it and keeps the answer.
  const voice = voiceDestination(sttSettings.remote)
  const voiceIsAskedByIOS = voice !== null && askedByIOS(voice.id)
  const [showLicences, setShowLicences] = useState(false)

  const [provider, setProvider] = useState<LLMProvider>(settings.llm_provider ?? 'proxy')
  const [url, setUrl] = useState('')
  const [model, setModel] = useState('')
  // Check what the form shows, saved or not, so a server can be tried before it is saved.
  const { healthState, health, healthError, checkConnection } = useConnectionCheck(provider, onActivationStateChange, {
    url,
    model
  })

  const fields = FIELD_MAP[provider]
  const activeTtsMode = TTS_MODES.find((mode) => mode.value === ttsSettings.mode) ?? TTS_MODES[0]
  const selectedVoice = ttsSettings.mode === 'pocket' ? (ttsSettings.pocketTts?.voice ?? 'marius') : ttsSettings.voice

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

  const handleSave = useCallback(() => {
    const patch: Partial<LLMConfig> = { llm_provider: provider }
    // Preserve the existing model when a desktop user leaves WebLLM to try the tour.
    if (isDesktopShell() && settings.llm_provider === 'mlc' && provider !== 'mlc' && settings.mlc_model) {
      patch.mlc_model = settings.mlc_model
    }
    // A pasted address keeps its path, minus a trailing slash: chat posts to it as saved, and the proxy
    // answers /api/chat, not /api/chat/.
    if (fields.urlKey) patch[fields.urlKey] = url.trim().replace(/\/+$/, '') as never
    if (fields.modelKey) patch[fields.modelKey] = model.trim() as never
    writeLocalOverrides(patch)
    LLMSettingsState.set((prev) => ({ ...prev, ...patch }))
    onClose()
  }, [provider, fields, url, model, onClose, settings])

  const handleReset = useCallback(async () => {
    clearLocalOverrides()
    clearTTSLocalOverrides()
    const runtime = await loadRuntimeConfig()
    LLMSettingsState.set(resolveLLMConfig(runtime, {}))
    TTSSettingsState.set(resolveTTSConfig(runtime, {}))
    setPersonalityPreference('friendly')
    setSelectedAvatarModel(AvatarOptions.Greg)
    setAvatarUrlDraft('')
    onClose()
  }, [onClose])

  const modelOptions = useMemo(() => COMMON_OLLAMA_MODELS, [])

  if (!isOpen) return null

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
    fontSize: isXR ? '1rem' : '0.9rem',
    fontFamily: 'inherit'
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

  const SectionHeader = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
    <div style={sectionHeaderStyle}>
      {icon}
      <span>{children}</span>
    </div>
  )

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Connection settings"
      style={{
        position: 'absolute',
        inset: 0,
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
        background: 'var(--xr-scrim-bg)',
        backdropFilter: 'var(--xr-scrim-filter)'
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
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
          padding: isXR ? '1.75rem' : '1.4rem',
          borderRadius: 'var(--radius-xl)',
          // Opaque: without a blur the page would show through the fields.
          background:
            'linear-gradient(180deg, color-mix(in srgb, var(--card) 78%, var(--background)) 0%, color-mix(in srgb, var(--accent) 40%, var(--background)) 100%)',
          border: '0.0625rem solid var(--xr-glass-border)',
          boxShadow: 'var(--xr-elevation)',
          color: 'var(--card-foreground)'
        }}
      >
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: isXR ? '1.35rem' : '1.15rem',
            fontWeight: 700,
            marginBottom: '1rem'
          }}
        >
          <SettingsIcon size={isXR ? 22 : 18} aria-hidden />
          <span>Settings</span>
        </div>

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
          {isNativeShell() && (
            <section aria-label="About" style={{ marginBottom: '1rem' }}>
              <div style={{ ...sectionHeaderStyle, paddingTop: 0, borderTop: 'none', marginTop: 0 }}>
                <Info size={13} aria-hidden />
                <span>About</span>
              </div>
              <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" style={aboutRowStyle}>
                Privacy Policy
                <ExternalLink size={15} aria-hidden />
              </a>
              <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" style={aboutRowStyle}>
                Support
                <ExternalLink size={15} aria-hidden />
              </a>
              {/* Only the iOS build writes these files into the app (apps/mobile sync:ios). */}
              {isIOSShell() && (
                <button type="button" onClick={() => setShowLicences(true)} style={aboutRowStyle}>
                  Licences and notices
                  <ChevronRight size={15} aria-hidden />
                </button>
              )}
            </section>
          )}
        <div style={{ ...sectionHeaderStyle, paddingTop: 0, borderTop: 'none', marginTop: 0 }}>
          <Server size={13} aria-hidden />
          <span>Connection</span>
        </div>

        <div style={{ marginBottom: '0.9rem' }}>
          <label style={labelStyle} htmlFor="settings-provider">
            LLM provider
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

        <div
          style={{
            marginBottom: '1.25rem',
            padding: '0.75rem',
            borderRadius: 'var(--radius-md)',
            border: '0.0625rem solid var(--border)',
            background: 'color-mix(in srgb, var(--popover) 75%, transparent)'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              marginBottom: '0.45rem'
            }}
          >
            <div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--card-foreground)' }}>
                Connection truth
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--muted-foreground)' }}>
                Check chat, memory, and voice before your first answer.
              </div>
            </div>
            <button
              type="button"
              onClick={() => void checkConnection()}
              disabled={healthState === 'checking'}
              style={{
                flexShrink: 0,
                border: '0.0625rem solid var(--border)',
                borderRadius: 'var(--radius-md)',
                background: 'transparent',
                color: 'var(--card-foreground)',
                padding: '0.45rem 0.6rem',
                fontSize: '0.75rem',
                cursor: healthState === 'checking' ? 'wait' : 'pointer',
                opacity: healthState === 'checking' ? 0.65 : 1
              }}
            >
              {healthState === 'checking' ? 'Checking…' : 'Check connection'}
            </button>
          </div>

          <ConnectionStatusPanel
            activationState={activationState}
            healthState={healthState}
            health={health}
            healthError={healthError}
            textStyle={{ fontSize: '0.78rem', color: 'var(--muted-foreground)' }}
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
                      style={{
                        flexShrink: 0,
                        minHeight: '2.5rem',
                        border: '0.0625rem solid color-mix(in srgb, var(--card-foreground) 35%, transparent)',
                        borderRadius: 'var(--radius-md)',
                        background: 'transparent',
                        color: 'var(--card-foreground)',
                        padding: '0.45rem 0.6rem',
                        fontSize: '0.75rem',
                        cursor: 'pointer'
                      }}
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

        <SectionHeader icon={<SlidersHorizontal size={13} aria-hidden />}>Behavior</SectionHeader>
        <ToggleRow
          label="Barge-in"
          hint="Interrupt the avatar when you start speaking"
          checked={appConfig.bargeInEnabled}
          onChange={(v) => AppConfigState.set((prev) => ({ ...prev, bargeInEnabled: v }))}
        />
        <ToggleRow
          label="Auto-submit"
          hint="Send your speech automatically after you pause"
          checked={appConfig.autoSubmitEnabled}
          onChange={(v) => AppConfigState.set((prev) => ({ ...prev, autoSubmitEnabled: v }))}
        />

        <SectionHeader icon={<UserRound size={13} aria-hidden />}>Avatar</SectionHeader>
        <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
          <nav aria-label="Start a scene" style={{display:'flex', gap:12, flexWrap:'wrap'}}>
            <a href="?env=retrofutura" style={{color:'inherit', paddingBlock:12}}>Night Shift with June</a>
            <a href="?env=datacenter-1970s" style={{color:'inherit', paddingBlock:12}}>Research lab</a>
            <a href="?env=none" style={{color:'inherit', paddingBlock:12}}>Studio</a>
          </nav>
          <small>Opening a scene starts a new session. Save changes first.</small>
          <label style={labelStyle} htmlFor="settings-avatar">
            Character
          </label>
          <select
            id="settings-avatar"
            style={inputStyle}
            value={AVATAR_KEYS.includes(avatarLabel) ? avatarLabel : 'custom'}
            onChange={(e) => {
              if (e.target.value === 'custom') return
              applyAvatar(e.target.value)
            }}
          >
            <optgroup label="Built-in GLB and VRM">
              {BUILT_IN_MODEL_KEYS.map((key) => (
                <option key={key} value={key}>
                  {faceLimitations[key] ? `${key} · ${faceLimitations[key]}` : key}
                </option>
              ))}
            </optgroup>
            <optgroup label="Microsoft Rocketbox (MIT)">
              {ROCKETBOX_MODEL_KEYS.map((key) => (
                <option key={key} value={key}>{key}</option>
              ))}
            </optgroup>
            <optgroup label="Procedural avatar">
              {Object.keys(ORB_AVATAR_OPTIONS).map((key) => (
                <option key={key} value={key}>{key}</option>
              ))}
            </optgroup>
            <optgroup label="Online CC0 models">
              {Object.keys(CC0_AVATAR_SOURCES).map((key) => (
                <option key={key} value={key}>{key}</option>
              ))}
            </optgroup>
            <option value="custom">Custom URL…</option>
          </select>
          <RocketboxCredits />

          <label style={labelStyle} htmlFor="settings-avatar-url">
            Custom avatar URL
          </label>
          <input
            id="settings-avatar-url"
            inputMode="url"
            {...identifierInputProps}
            style={inputStyle}
            placeholder="https://models.readyplayer.me/….glb  ·  or a .vrm URL"
            value={avatarUrlDraft}
            onChange={(e) => setAvatarUrlDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyAvatar(avatarUrlDraft)
            }}
            onBlur={() => avatarUrlDraft.trim() && applyAvatar(avatarUrlDraft)}
          />
          {(avatarError || avatarState.failedModel) && (
            <div role="alert" style={{ fontSize: 11, color: 'var(--destructive, #f87171)', overflowWrap: 'anywhere' }}>
              {avatarError ?? `Could not load ${avatarState.failedModel}, so the default avatar is shown.`}
            </div>
          )}
          {facialRig && (
            <div style={{ fontSize: 11, opacity: 0.7 }}>
              Facial rig: <strong>{facialRig.info.label}</strong> · {facialRig.names.length} channels
              {facialRig.tier === 'none' && ' — body animation only'}
            </div>
          )}
        </div>

        <SectionHeader icon={<Sparkles size={13} aria-hidden />}>Personality</SectionHeader>
        <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
          <label style={labelStyle} htmlFor="settings-personality">Conversation and motion style</label>
          <select
            id="settings-personality"
            style={inputStyle}
            value={personalitySettings.selected}
            onChange={(event) => setPersonalityPreference(event.target.value)}
          >
            {PERSONALITY_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label} — {option.description}</option>
            ))}
          </select>
          <div style={{ fontSize: 11, opacity: 0.7 }}>
            Applies to the avatar’s idle gesture mix and the next assistant response.
          </div>
        </div>

        <SectionHeader icon={<AudioLines size={13} aria-hidden />}>Voice</SectionHeader>
        <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
          <label style={labelStyle} htmlFor="settings-tts-mode">Speech engine</label>
          <select
            id="settings-tts-mode"
            style={inputStyle}
            value={ttsSettings.mode}
            onChange={(event) => updateTTSSettings({ mode: event.target.value as TTSMode, voice: '' })}
          >
            {TTS_MODES.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
          </select>
          <div style={{ fontSize: 11, opacity: 0.7 }}>{activeTtsMode.hint}</div>

          {ttsSettings.mode === 'browser' && (
            <>
              <label style={labelStyle} htmlFor="settings-tts-voice">Device voice</label>
              <select
                id="settings-tts-voice"
                style={inputStyle}
                value={selectedVoice}
                onChange={(event) => updateTTSSettings({ voice: event.target.value })}
              >
                <option value="">Device default</option>
                {browserVoices.map((voice) => {
                  const value = voice.voiceURI || voice.name
                  return <option key={value} value={value}>{voice.name} · {voice.lang}</option>
                })}
              </select>
              {browserVoices.length === 0 && <div style={{ fontSize: 11, opacity: 0.7 }}>No installed voices are exposed by this browser.</div>}
            </>
          )}

          {ttsSettings.mode === 'local' && (
            <>
              <label style={labelStyle} htmlFor="settings-tts-voice">Piper voice</label>
              <select
                id="settings-tts-voice"
                style={inputStyle}
                value={localVoices.includes(selectedVoice) ? selectedVoice : ''}
                onChange={(event) => updateTTSSettings({ voice: event.target.value })}
              >
                <option value="">Engine default ({'en_US-hfc_male-medium'})</option>
                {localVoices.map((voice) => <option key={voice} value={voice}>{voice}</option>)}
              </select>
              {localVoices.length === 0 && <div style={{ fontSize: 11, opacity: 0.7 }}>Voice IDs load when the local voice catalog is available.</div>}
            </>
          )}

          {ttsSettings.mode === 'pocket' && (
            <>
              <label style={labelStyle} htmlFor="settings-tts-voice">Pocket TTS voice</label>
              <select
                id="settings-tts-voice"
                style={inputStyle}
                value={POCKET_VOICES.includes(selectedVoice) ? selectedVoice : 'marius'}
                onChange={(event) => updateTTSSettings({
                  pocketTts: {
                    serverUrl: ttsSettings.pocketTts?.serverUrl ?? defaultTTSConfig.pocketTts!.serverUrl,
                    voice: event.target.value
                  }
                })}
              >
                {POCKET_VOICES.map((voice) => <option key={voice} value={voice}>{voice}</option>)}
              </select>
            </>
          )}

          {(ttsSettings.mode === 'remote' || ttsSettings.mode === 'headtts') && (
            <>
              <label style={labelStyle} htmlFor="settings-tts-voice">Backend voice ID (optional)</label>
              <input
                id="settings-tts-voice"
                {...identifierInputProps}
                style={inputStyle}
                placeholder="Use the backend default"
                list={ttsSettings.mode === 'remote' ? 'settings-openai-tts-voice-suggestions' : undefined}
                value={ttsSettings.voice}
                onChange={(event) => updateTTSSettings({ voice: event.target.value })}
              />
              {ttsSettings.mode === 'remote' && (
                <>
                  <datalist id="settings-openai-tts-voice-suggestions">
                    {OPENAI_TTS_VOICE_SUGGESTIONS.map((voice) => <option key={voice} value={voice} />)}
                  </datalist>
                  <div style={{ fontSize: 11, opacity: 0.7 }}>
                    Suggestions for OpenAI-compatible TTS; the configured server decides which voices it supports.
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <SectionHeader icon={<MonitorCog size={13} aria-hidden />}>Graphics</SectionHeader>
        <ToggleRow
          label="WebGPU rendering"
          hint={hasWebGPU ? 'Faster rendering where supported' : 'Not supported on this device'}
          checked={appConfig.webGPUEnabled}
          disabled={!hasWebGPU}
          onChange={(v) => AppConfigState.set((prev) => ({ ...prev, webGPUEnabled: v }))}
        />

        </div>

        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            gap: '0.6rem',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: '1rem',
            paddingTop: '1rem',
            borderTop: '0.0625rem solid var(--border)'
          }}
        >
          <button
            onClick={handleReset}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--muted-foreground)',
              fontSize: isXR ? '0.95rem' : '0.85rem',
              cursor: 'pointer',
              textDecoration: 'underline',
              padding: '0.4rem',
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
            <button
              onClick={onClose}
              style={{
                background: 'transparent',
                border: '0.0625rem solid var(--border)',
                color: 'var(--card-foreground)',
                padding: isXR ? '0.7rem 1.1rem' : '0.55rem 0.9rem',
                borderRadius: 'var(--radius-md)',
                fontSize: isXR ? '1rem' : '0.9rem',
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              style={{
                background: 'var(--primary)',
                border: '0.0625rem solid var(--primary)',
                color: 'var(--primary-foreground)',
                padding: isXR ? '0.7rem 1.25rem' : '0.55rem 1rem',
                borderRadius: 'var(--radius-md)',
                fontSize: isXR ? '1rem' : '0.9rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Save
            </button>
          </div>
        </div>
      </div>
      {showLicences && <LicencesSheet onClose={() => setShowLicences(false)} />}
    </div>
  )
}
