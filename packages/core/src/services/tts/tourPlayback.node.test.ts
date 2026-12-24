import { describe, expect, it, vi } from 'vitest'
import { SCENES } from '../../components/scene/environment/scenes'
import { characterFor } from '../characters'
import { juneRecording, tourReply } from '../llm/config/bay07'
import { guideReply } from '../llm/config/guide'
import { helpLine } from '../stage/stageReplies'
import { recordingOf } from './recordings'
import { tourPlayback } from './tourPlayback'

const tourAgent = () => ({
  state: { ttsIsSpeaking: false, ttsAudioQueue: 0, llmThinking: false, vadIsListening: false, sttIsListening: false },
  actions: {
    submitMessage: vi.fn(),
    stopSpeaking: vi.fn(),
    speak: vi.fn(async (_line: string) => 1),
    getTTSQueueStatus: vi.fn(() => ({ isProcessing: false, queueLength: 0, nextExpectedId: 1, messages: [] }))
  }
})

const june = { id: 'june', name: 'June' }
const answer = { id: '1', isUser: false, text: tourReply('tape'), timestamp: 0 }

describe('Bay 07 recorded tour transport', () => {
  it('starts the welcome as one scripted turn only on activation', () => {
    const agent = tourAgent()
    const control = tourPlayback(agent, null, june)
    expect(control?.action).toBe('Intro')
    expect(agent.actions.submitMessage).not.toHaveBeenCalled()
    control?.run()
    expect(agent.actions.submitMessage).toHaveBeenCalledExactlyOnceWith('Who is June?')
    expect(agent.actions.speak).not.toHaveBeenCalled()
  })

  it.each(['hello', 'tape', 'screen', 'noise', 'unknown'])('replays the %s answer with exact recordings and no new turn', prompt => {
    const agent = tourAgent()
    const text = tourReply(prompt)
    const control = tourPlayback(agent, { ...answer, text }, june)
    expect(control?.action).toBe('Replay')
    control?.run()
    const lines = agent.actions.speak.mock.calls.map(([line]) => line)
    expect(lines.join(' ')).toBe(text)
    expect(lines.every(juneRecording)).toBe(true)
    expect(agent.actions.submitMessage).not.toHaveBeenCalled()
    expect(agent.actions.stopSpeaking).not.toHaveBeenCalled()
  })

  it.each(SCENES.filter(({ guide }) => guide))('replays every answer that the host of $label gives', (scene) => {
    const host = characterFor(scene.host)!
    // A farewell has no words of its own to be found by: small talk knows it.
    const asked = [...scene.stage.things, ...scene.guide!.topics].map(({ words }) => words[0] ?? 'goodbye')
    const replies = ['hello', 'something else', ...asked].map((words) => guideReply(scene, words)!.response)
    const uses = scene.stage.things.flatMap(({ use }) => use?.line ?? [])
    for (const text of [...replies, ...uses, helpLine(scene.stage)]) {
      const agent = tourAgent()
      tourPlayback(agent, { ...answer, text }, host)?.run()
      const lines = agent.actions.speak.mock.calls.map(([line]) => line)
      expect(lines.join(' ')).toBe(text)
      expect(lines.filter((line) => !recordingOf(host.id, line))).toEqual([])
    }
  })

  it.each([{ ttsAudioQueue: 1 }, { llmThinking: true }, { ttsIsSpeaking: true }])('stops a turn at any stage %j', progress => {
    const agent = tourAgent()
    Object.assign(agent.state, progress)
    const control = tourPlayback(agent, answer, june)
    expect(control?.action).toBe('Stop')
    control?.run()
    expect(agent.actions.stopSpeaking).toHaveBeenCalledOnce()
    expect(agent.actions.speak).not.toHaveBeenCalled()
    expect(agent.actions.submitMessage).not.toHaveBeenCalled()
  })

  it('cannot stack playback through an already rendered button', () => {
    const agent = tourAgent()
    const control = tourPlayback(agent, answer, june)
    const queue = agent.actions.getTTSQueueStatus()
    agent.actions.getTTSQueueStatus.mockReturnValueOnce({ ...queue, isProcessing: true })
    control?.run()
    agent.actions.getTTSQueueStatus.mockReturnValueOnce({ ...queue, queueLength: 1 })
    control?.run()
    expect(agent.actions.speak).not.toHaveBeenCalled()
  })

  it('keeps the new control away from live voice, other modes and active listening', () => {
    const agent = tourAgent()
    expect(tourPlayback(agent, null, undefined)).toBeUndefined()
    expect(tourPlayback(agent, answer, undefined)).toBeUndefined()
    agent.state.vadIsListening = true
    expect(tourPlayback(agent, answer, june)).toBeUndefined()
    agent.state.vadIsListening = false
    agent.state.sttIsListening = true
    expect(tourPlayback(agent, null, june)).toBeUndefined()
  })

  it('ignores user text, reported or system messages, streams and unrecorded suffixes', () => {
    for (const update of [
      { isUser: true }, { reported: true }, { notice: true }, { text: '' },
      { text: answer.text + '...' }, { text: answer.text + ' private' }, { text: 'Other words.' }
    ]) expect(tourPlayback(tourAgent(), { ...answer, ...update }, june)).toBeUndefined()
  })
})
