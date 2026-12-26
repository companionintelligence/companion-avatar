import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MuseumView, SCENES, sceneFor, type SceneSpec } from '@ci-avatar/core'
import { guideReply } from '../../../packages/core/src/services/llm/config/guide'
import { SceneConsole } from './SceneConsole'

vi.mock('../../../packages/core/src/components/scene/Viewport3D', () => ({ Viewport3D: () => null }))
vi.mock('../../../packages/core/src/components/scene/Scene3D', () => ({ Scene3D: () => null }))
vi.mock('../../../packages/core/src/components/scene/avatar/AvatarModel', () => ({ AvatarModel: () => null }))
vi.mock('../../../packages/core/src/services/vad/vadAssets', () => ({ vadAssetPaths: () => ({}) }))

afterEach(() => {
  cleanup()
  MuseumView.set({})
})

function show(scene: SceneSpec) {
  const ask = vi.fn()
  render(
    <SceneConsole
      scene={scene}
      host="June"
      framing="room"
      onFramingChange={vi.fn()}
      scripted
      talking={false}
      ask={ask}
    />
  )
  return ask
}

const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('Museum tour controls', () => {
  it.each(SCENES.filter((s) => s.id.startsWith('museum-')))(
    '$label has four close-ups with matching explanations and a working quiz',
    (scene) => {
      const ask = show(scene)
      const menu = screen.getByRole('combobox', { name: 'Museum room' }) as HTMLSelectElement
      expect(menu.value).toBe(scene.id)
      expect(Array.from(menu.options, (item) => item.value)).toEqual([
        'museum-1960s',
        'museum-1970s',
        'museum-1980s',
        'museum-1990s',
        'datacenter-1970s',
        'retrofutura'
      ])
      choose('Quiz me')
      choose('Answer')
      expect(ask.mock.calls).toEqual([['Quiz me'], ['What’s the answer?']])
      choose('Exhibits')
      choose('Previous exhibit')
      expect(MuseumView.get().exhibit).toBe(scene.stage.things[3].id)
      for (const thing of scene.stage.things) {
        choose('Next exhibit')
        expect(MuseumView.get()).toEqual({ room: scene.id, exhibit: thing.id })
        choose(thing.id === 'apple' ? 'Apple II' : 'Explain')
        expect(guideReply(scene, ask.mock.lastCall![0])?.response).toEqual(thing.line)
        if (thing.id === 'apple') {
          choose('IBM 5110')
          expect(guideReply(scene, ask.mock.lastCall![0])?.response).toEqual(
            scene.guide!.topics.find((t) => t.id === 'portable')!.line
          )
        }
        if (thing.use) {
          choose(thing.use.on)
          expect(ask).toHaveBeenLastCalledWith(thing.use.on)
        }
      }
      fireEvent.change(screen.getByRole('combobox', { name: 'Exhibit' }), { target: { value: '1' } })
      expect(MuseumView.get().exhibit).toBe(scene.stage.things[1].id)
      choose('Room')
      expect(MuseumView.get().exhibit).toBeUndefined()
      expect(screen.queryByRole('combobox', { name: 'Exhibit' })).toBeNull()
    }
  )

  it('keeps the 1976 shift available with a payroll question and its own camera', () => {
    const scene = sceneFor('retrofutura')
    show(scene)
    expect(screen.queryByRole('button', { name: 'Exhibits' })).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Camera framing' })).toBeTruthy()
    expect(guideReply(scene, 'What was a payroll run like?')?.response).toContain('mount the tape')
  })
})
