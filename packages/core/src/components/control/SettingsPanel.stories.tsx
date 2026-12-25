import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, spyOn, userEvent, waitFor, within } from 'storybook/test'

import { AppConfigState } from '../../app/appConfig'
import { clearLocalOverrides, readLocalOverrides, writeLocalOverrides } from '../../config/appConfigService'
import { LLMSettingsState, TTSSettingsState } from '../../config/settingsStore'
import type { LLMConfig } from '../../services/llm/config/llmConfig'
import { SettingsPanel } from './SettingsPanel'

const meta = {
  title: 'Control/SettingsPanel',
  component: SettingsPanel,
  parameters: { layout: 'fullscreen' },
  args: { isOpen: true, onClose: fn() }
} satisfies Meta<typeof SettingsPanel>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The panel writes to shared stores and to localStorage. A story that changes them puts them back
 * when it ends, so the next story starts from the same settings.
 */
const keepSettings = () => {
  const settings = LLMSettingsState.get()
  const voice = TTSSettingsState.get()
  const appConfig = AppConfigState.get()
  const overrides = readLocalOverrides()
  return () => {
    clearLocalOverrides()
    if (Object.keys(overrides).length > 0) writeLocalOverrides(overrides)
    LLMSettingsState.set(settings)
    TTSSettingsState.set(voice)
    AppConfigState.set(appConfig)
  }
}

export const Open: Story = {}

const size = (width: string, height: string) => ({ name: `${width} x ${height}`, styles: { width, height } })

/**
 * The card fits the page: its title and its buttons stay in view while the middle scrolls to its last setting,
 * everything that can be pressed is as large as a finger, and a phone has no reason to zoom in.
 */
const Fits: Story = {
  beforeEach: keepSettings,
  parameters: { viewport: { options: { small: size('320px', '568px'), side: size('667px', '375px') } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const dialog = canvas.getByRole('dialog', { name: 'Settings' })
    const controls = () =>
      [...dialog.querySelectorAll('button, a, input, select, summary')]
        .map((control) => control.closest('label') ?? control)
        .filter((control) => control.checkVisibility())
    const save = canvas.getByRole('button', { name: 'Save' })
    // After the last setting come Reset, Cancel and Save.
    const last = controls().at(-4)!
    // The text of the page takes its final size when its font has loaded.
    await waitFor(() => {
      last.scrollIntoView({ block: 'end' })
      const out = [canvas.getByRole('heading', { name: 'Settings' }), last, save].filter((part) => {
        const { top, bottom, left, right } = part.getBoundingClientRect()
        return top < 0 || left < 0 || bottom > window.innerHeight || right > window.innerWidth
      })
      expect(out.map((part) => part.textContent)).toEqual([])
    })
    await expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(save.getBoundingClientRect().top)

    const small = controls().filter((control) => control.getBoundingClientRect().height < 44)
    await expect(small.map((control) => control.textContent)).toEqual([])

    // An iPhone zooms in on a field with smaller letters, and stays there. A speech server's voice is a name to type.
    await userEvent.selectOptions(canvas.getByLabelText('Kind of voice'), 'A speech server')
    const fields = [...dialog.querySelectorAll('input:not([type="radio"], [type="range"]), select, textarea')]
    const fine = fields.filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16)
    await expect(fields.length).toBeGreaterThan(4)
    await expect(fine.map((field) => field.id)).toEqual([])
  }
}
export const OnASmallPhone: Story = { ...Fits, globals: { viewport: { value: 'small' } } }
export const OnAPhoneOnItsSide: Story = { ...Fits, globals: { viewport: { value: 'side' } } }

/** The keyboard of a phone leaves about half of the page. The whole card fits there, with the field somebody types in. */
export const BesideAKeyboard: Story = {
  parameters: { viewport: { options: { phone: size('402px', '714px') } } },
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const field = canvas.getByLabelText('Custom avatar URL')
    // The lowest place in the card where it can be tapped.
    field.scrollIntoView({ block: 'end' })
    field.focus()

    const seen = { top: 164, height: 411 }
    spyOn(window.visualViewport!, 'height', 'get').mockReturnValue(seen.height)
    spyOn(window.visualViewport!, 'offsetTop', 'get').mockReturnValue(seen.top)
    spyOn(window.visualViewport!, 'pageTop', 'get').mockReturnValue(seen.top)
    window.visualViewport!.dispatchEvent(new Event('resize'))

    await waitFor(() => {
      const [title, typed, save] = [
        canvas.getByRole('heading', { name: 'Settings' }),
        field,
        canvas.getByRole('button', { name: 'Save' })
      ].map((part) => part.getBoundingClientRect())
      expect(title.top).toBeGreaterThan(seen.top)
      expect(typed.top).toBeGreaterThan(title.bottom)
      expect(save.top).toBeGreaterThan(typed.bottom)
      expect(save.bottom).toBeLessThan(seen.top + seen.height)
    })
  }
}

/** An Android phone on its side leaves these rows. All of the card scrolls, so that nothing lies over a field. */
export const BesideAKeyboardOnItsSide: Story = {
  parameters: { viewport: { options: { low: size('839px', '122px') } } },
  globals: { viewport: { value: 'low' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // `scrollIntoView` would also move a card that no finger can.
    await expect(getComputedStyle(canvasElement.querySelector('.sheet')!).overflowY).toBe('auto')
    for (const part of [canvas.getByLabelText('Custom avatar URL'), canvas.getByRole('button', { name: 'Save' })]) {
      part.scrollIntoView({ block: 'center' })
      const { left, top, width, height } = part.getBoundingClientRect()
      await expect(document.elementFromPoint(left + width / 2, top + height / 2)).toBe(part)
    }
  }
}

/** The gallery stands beside the element that holds the avatar and its settings. While they are open it takes no press. */
export const CoversTheWholePage: Story = {
  decorators: [
    (Story) => (
      <div style={{ position: 'fixed', inset: 0, display: 'flex' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Story />
        </div>
        <section aria-label="Gallery" style={{ width: '20%' }} />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const { left, top } = canvas.getByRole('region', { name: 'Gallery' }).getBoundingClientRect()
    await expect(document.elementFromPoint(left + 5, top + 5)).toBe(
      canvas.getByRole('dialog', { name: 'Settings' })
    )
  }
}

/** Cancel closes the dialog. A click inside the card, here on its title, does not. */
export const CancelCloses: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('heading', { name: 'Settings' }))
    await expect(args.onClose).not.toHaveBeenCalled()

    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }))
    await expect(args.onClose).toHaveBeenCalledTimes(1)
  }
}

/** The button that checks the connection has the focus, and keeps it while it waits for an answer. */
export const ChecksTheConnection: Story = {
  beforeEach: () => {
    spyOn(window, 'fetch').mockReturnValue(new Promise(() => {}))
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.selectOptions(canvas.getByLabelText('Replies come from'), 'proxy')
    await userEvent.click(canvas.getByRole('button', { name: 'Check connection' }))
    const checking = await canvas.findByRole('button', { name: 'Checking…' })
    // A browser takes the focus off a button that is no use only when it draws the next picture.
    await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))
    await expect(checking).toHaveFocus()
  }
}

/** Each behaviour switch turns its setting over on every click. */
export const SwitchesFlip: Story = {
  beforeEach: keepSettings,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const name of ['Interrupt by speaking', 'Send when you pause']) {
      const toggle = canvas.getByRole('switch', { name })
      const before = toggle.getAttribute('aria-checked')
      await userEvent.click(toggle)
      await expect(toggle).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true')
      await userEvent.click(toggle)
      await expect(toggle).toHaveAttribute('aria-checked', before)
    }
  }
}

/** Save keeps what the form shows, here a provider and its model, and closes the dialog. */
export const SaveKeepsTheForm: Story = {
  beforeEach: keepSettings,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.selectOptions(canvas.getByLabelText('Replies come from'), 'ollama')
    const model = canvas.getByLabelText('Model')
    await userEvent.clear(model)
    await userEvent.type(model, 'story-model')
    await expect(args.onClose).not.toHaveBeenCalled()

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    await expect(args.onClose).toHaveBeenCalledTimes(1)
    const saved = { llm_provider: 'ollama', ollama_model: 'story-model' }
    await expect(LLMSettingsState.get()).toMatchObject(saved)
    await expect(readLocalOverrides()).toMatchObject(saved)
  }
}

/** Reset drops the saved settings, then closes the dialog. On a narrow card it reads "Reset". */
export const ResetDropsSaved: Story = {
  beforeEach: () => {
    const restore = keepSettings()
    const saved: Partial<LLMConfig> = { llm_provider: 'ollama', ollama_model: 'story-model' }
    writeLocalOverrides(saved)
    LLMSettingsState.set((prev) => ({ ...prev, ...saved }))
    return restore
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByLabelText('Model')).toHaveValue('story-model')

    await userEvent.click(canvas.getByRole('button', { name: /^Reset/ }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalledTimes(1), { timeout: 5000 })
    await expect(readLocalOverrides()).toEqual({})
    await expect(LLMSettingsState.get().ollama_model).not.toBe('story-model')
  }
}
