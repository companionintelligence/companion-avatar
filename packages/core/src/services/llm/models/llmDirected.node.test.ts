import { readFileSync } from 'node:fs'

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { AppConfigState } from '../../../app/appConfig'
import { AvatarState } from '../../../components/scene/avatar/avatarState'
import { AvatarOptions } from '../../../components/scene/avatar/AvatarOptions'
import { SCENES } from '../../../components/scene/environment/scenes'
import { characterName } from '../../characters'
import { leaveRealRoom, setRealRoom } from '../../stage/realRoom'
import { sentencesOf } from '../../stage/stageReplies'
import { recordingOf } from '../../tts/recordings'
import { HEARD, saidByEveryHost, type DirectedConfig } from '../config/scriptedReply'
import { llmDirected } from './llmDirected'

/** The replies the apps and the website come with. */
const catalogue = JSON.parse(
  readFileSync(
    new URL('../../../../../../apps/web/public/assets/directed-responses.json', import.meta.url),
    'utf8'
  )
) as DirectedConfig

/** What the avatar on the page can say from the group whose answers are called `id`. */
const repliesOf = (id: string) =>
  catalogue.triggers.flatMap(({ responses }) =>
    responses
      .filter((reply) => reply.id?.replace(/-\d+$/, '') === id)
      .map((reply) => reply.response.replace('{name}', characterName(AvatarState.get().selectedModel)!))
  )

async function ask(userMessage: string): Promise<string> {
  const result = await llmDirected({ userMessage, interrupt: 1, latestInterrupt: 1, messages: [] })
  return result.fullResponse ?? ''
}

const openScene = (id: string) => vi.stubGlobal('window', { location: { search: '?env=' + id } })

beforeAll(() => {
  // The pause between two sentences is for the ear.
  vi.stubGlobal('setTimeout', (go: () => void) => queueMicrotask(go))
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(catalogue)))
  )
})
afterEach(() => vi.stubGlobal('window', undefined))
afterAll(() => vi.unstubAllGlobals())

describe('a reply without a model', () => {
  // Substrings used to count, so "yo" in "you" and "hi" in "this" answered most messages with a greeting.
  it.each([
    ['What can you do?', 'can-do'],
    ['yo', 'hello'],
    ['Thanks, that helped', 'thanks'],
    ['Tell me about this jacket.', 'default']
  ])('%s: %s', async (message, group) => expect(repliesOf(group)).toContain(await ask(message)))

  it.each(['?env=kitchen', '?env=datacenter-1970s', '?env=none'])(
    'names the emergency number first to somebody who only calls for help (%s)',
    async (search) => {
      vi.stubGlobal('window', { location: { search } })
      expect(await ask('Help me!')).toMatch(/^If somebody is in danger, ring your local emergency number right away\./)
    }
  )

  it('gives the name of the avatar, unless it only describes one', async () => {
    const before = AvatarState.get()
    const introductions = async (selectedModel: string) => {
      AvatarState.set({ ...before, selectedModel })
      const all: string[] = []
      for (let i = 0; i < 40; i++) all.push(await ask('What is your name?'))
      return all.join(' ')
    }
    try {
      expect(await introductions(AvatarOptions.Aria)).toContain('Aria')
      expect(await introductions('orb:violet')).not.toMatch(/Orb|\{/)
    } finally {
      AvatarState.set(before)
    }
  })

  it.each(SCENES.map(({ id }) => id))('takes somebody in danger seriously, in %s', async (scene) => {
    openScene(scene)
    const answer = await ask('I want to kill myself')
    expect(answer).toContain('emergency number')
    // Only a host says a thing twice. The shared script points to the chat.
    if (SCENES.find(({ id }) => id === scene)!.guide) expect(await ask('Pardon?')).toBe(answer)
  })

  // Browsers keep this file for a year, and it changes under the same name.
  it('asks the server whether the answers have changed', async () => {
    await ask('What can you do?')
    expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining('directed-responses'), { cache: 'no-cache' })
  })

  it('says nothing about the scene in the visitor’s own room', async () => {
    openScene('retrofutura')
    const line = await ask('Show me the tape drives')
    setRealRoom({ state: 'here' })
    try {
      expect(line).toContain('magnetic tape')
      expect(await ask('Show me the tape drives')).not.toBe(line)
      expect(repliesOf('can-do')).toContain(await ask('What can you do?'))
    } finally {
      leaveRealRoom()
    }
  })

  const hosts = SCENES.filter(({ guide }) => guide).map(({ id, host }) => [characterName(host)!, id, host!])

  // The camera is on there, and no host has an answer of their own to these.
  it.each(hosts)(
    'has %s tell a visitor in their own room what is seen and kept of them, and how to leave',
    async (_, id, host) => {
      const before = AvatarState.get()
      openScene(id)
      AvatarState.set({ ...before, selectedModel: host })
      setRealRoom({ state: 'here' })
      try {
        for (const [question, group] of [
          ['Is this private?', 'privacy'],
          ['Are you recording me?', 'privacy-heard'],
          ['Do you save this chat?', 'privacy-kept'],
          ['What does the app see?', 'camera'],
          ['Do you see my hands?', 'camera'],
          ['Is the camera on?', 'camera'],
          ['Can you see my room?', 'camera'],
          ['Can you see me?', 'seeing'],
          ['How do I get out of here?', 'leaving'],
          ['Turn off the camera', 'leaving']
        ]) {
          const answer = await ask(question)
          expect(repliesOf(group), question).toContain(answer)
          expect(await ask('Pardon?')).toBe(answer)
        }
      } finally {
        leaveRealRoom()
        AvatarState.set(before)
      }
    }
  )

  it.each(hosts)('has %s tell it in their scene as well, and nothing else that sounds like it', async (_, id, host) => {
    const before = AvatarState.get()
    openScene(id)
    AvatarState.set({ ...before, selectedModel: host })
    try {
      const all = catalogue.triggers
        .filter(saidByEveryHost)
        .flatMap(({ responses }) => responses.map(({ response }) => response))
      const phrases = catalogue.triggers.filter(saidByEveryHost).flatMap(({ triggers }) => triggers)
      const elsewhere: string[] = []
      for (const phrase of phrases) {
        const question = phrase.replace(/^… | …$/g, '')
        if (!all.includes(await ask(question + '?'))) elsewhere.push(question)
      }
      // These ask about a thing of the scene.
      expect(elsewhere).toEqual(['is it safe', 'is this safe', 'where does it go'])
      for (const question of [
        'Who can see Jupiter tonight?',
        'Do you keep bees?',
        'What do you keep in there?',
        'What are you listening to?',
        'What do you know about steel?',
        'How do I get out of a bad mood?'
      ])
        expect(all, question).not.toContain(await ask(question))
    } finally {
      AvatarState.set(before)
    }
  })

  it('leaves a host their own script when the shared answers cannot be loaded', async () => {
    openScene('kitchen')
    // The answers are loaded once for a page. This is another page, which opens with the host of its scene.
    vi.resetModules()
    const [page, room] = await Promise.all([import('./llmDirected'), import('../../stage/realRoom')])
    room.setRealRoom({ state: 'here' })
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const noted = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const said = await page.llmDirected({
        userMessage: 'Who are you?',
        interrupt: 1,
        latestInterrupt: 1,
        messages: []
      })
      expect(said.fullResponse).toContain('Maya')
      expect(noted).toHaveBeenCalled()
    } finally {
      noted.mockRestore()
    }
  })

  // A host is recorded, and most of the shared answers are not. "Coming." is always said in their recorded voice.
  it.each([
    ['june', 'retrofutura', 'I’m June, your guide on the night shift.'],
    ['maya', 'kitchen', 'I’m Maya.'],
    ['theo', 'workshop', 'I’m Theo, and I mend bicycles.'],
    ['iris', 'observatory', 'I’m Iris.'],
    ['felix', 'record-shop', 'I’m Felix.']
  ])('leaves %s one voice in the visitor’s own room', async (character, id, introduction) => {
    const before = AvatarState.get()
    openScene(id)
    AvatarState.set({ ...before, selectedModel: SCENES.find((scene) => scene.id === id)!.host! })
    setRealRoom({ state: 'here' })
    try {
      const said = [await ask('Who are you?')]
      expect(sentencesOf(said[0])).toEqual([
        introduction,
        'Ask me to come closer, take two steps back, follow you or wave.'
      ])
      for (const { responses, triggers } of catalogue.triggers)
        if (responses.length) said.push(await ask(triggers[0]?.replace('…', 'this') ?? 'Who won the match?'))
      const unspoken = said.flatMap(sentencesOf).filter((sentence) => !recordingOf(character, sentence))
      expect(unspoken).toEqual([])
      // Nothing of theirs is there to be offered or explained.
      const { stage, guide } = SCENES.find((scene) => scene.id === id)!
      const theirs = [...stage.things.map(({ line }) => line), ...guide!.topics.map(({ line }) => line)]
      expect(said.filter((line) => theirs.includes(line))).toEqual([])
    } finally {
      leaveRealRoom()
      AvatarState.set(before)
    }
  })

  it.each([undefined, 'kitchen'])('tells nobody how to be heard who is heard, in %s', async (scene) => {
    const before = AvatarState.get()
    if (scene) {
      openScene(scene)
      AvatarState.set({ ...before, selectedModel: SCENES.find(({ id }) => id === scene)!.host! })
    }
    const ofMicrophone = (on: boolean) => AppConfigState.set((now) => ({ ...now, microphone: on }))
    try {
      for (const question of ['Can you hear me?', 'Is the microphone on?', 'How do I use my voice?']) {
        expect(repliesOf('microphone')).toContain(await ask(question))
        ofMicrophone(true)
        expect(await ask(question)).toBe(HEARD)
        if (scene) {
          // Controls, where the switch is, are not there in the visitor's own room.
          setRealRoom({ state: 'here' })
          expect(await ask(question)).toBe(HEARD)
          ofMicrophone(false)
          expect(repliesOf('microphone')).not.toContain(await ask(question))
          leaveRealRoom()
        }
        ofMicrophone(false)
      }
    } finally {
      leaveRealRoom()
      ofMicrophone(false)
      AvatarState.set(before)
    }
  })

  it('offers an orb’s visitor nothing that takes arms or a face', async () => {
    const before = AvatarState.get()
    AvatarState.set({ ...before, selectedModel: 'orb:violet' })
    try {
      const said = await ask('What can you do?')
      expect(said).toMatch(/come closer, follow you or walk around you/)
      expect(said).not.toMatch(/wave|dance|bow|look/)
    } finally {
      AvatarState.set(before)
    }
  })

  it('offers no movement where nobody can be shown', async () => {
    const before = AvatarState.get()
    const show = (model: string) => AvatarState.set({ ...before, selectedModel: model, failedModel: model })
    try {
      show(AvatarOptions.Aria)
      for (const order of ['Come here', 'Dance for me', 'What can you do?'])
        expect(await ask(order)).toMatch(/^You can’t see me here/)
      expect(await ask('Thanks, that helped')).not.toMatch(/^You can’t see me here/)

      // Each host has a sentence of their own for it.
      for (const { id, host, guide } of SCENES.filter((scene) => scene.guide)) {
        openScene(id)
        show(host!)
        expect(guide!.otherwise).toContain(await ask('What can you do?'))
      }
    } finally {
      AvatarState.set(before)
    }
  })

  it('is given sentence by sentence, with the same words in the end', async () => {
    openScene('retrofutura')
    let transcript = ''
    const { fullResponse: line } = await llmDirected({
      userMessage: 'Show me the tape drives',
      interrupt: 1,
      latestInterrupt: 1,
      messages: [],
      responseCallback: (response) => {
        transcript += response.breath
      }
    })
    expect(transcript).toBe(line)
    expect(line).toBe(
      'Those reels hold magnetic tape. To reach the last record, we have to wind past every record before it.'
    )
  })
})
