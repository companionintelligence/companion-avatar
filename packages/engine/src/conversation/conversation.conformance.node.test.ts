import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { ConversationMachine } from './ConversationMachine'
import {
  accepts,
  acceptsInput,
  initial,
  isSpeaking,
  send,
  transition,
  type ConversationEvent,
  type ConversationState,
  type State
} from './gen/conversation'
import { decodeState, replay, type Adapter } from './gen/conversation.replay'
import { parseItfTrace } from './gen/itf'

/**
 * Conformance between spec/conversation/conversation.qnt and the code, both ways.
 *
 * The traces in ./traces come from `quint run --mbt` (agentctl spec traces). Each one is
 * replayed against the generated core and against ConversationMachine, and the state and
 * the ignored count must match the model after every event. The machine adapter also checks
 * what the model leaves out: revision counts the accepted events, every accepted event
 * notifies the listeners once, and accepts(), isSpeaking and acceptsInput agree with the spec.
 *
 * Random traces rarely reach some cells of the table (speaking is a rare state), so a second
 * test drives the machine into each of the six states and sends each of the twelve events.
 */

const TRACES = new URL('./traces/', import.meta.url)
const MODEL = new URL('../../../../spec/conversation/conversation.qnt', import.meta.url)

const STATES: readonly ConversationState[] = ['idle', 'listening', 'thinking', 'speaking', 'interrupted', 'failed']
const EVENTS: readonly ConversationEvent[] = [
  'MIC_OPENED',
  'SPEECH_DETECTED',
  'MIC_CLOSED',
  'USER_SUBMITTED',
  'RESPONSE_STARTED',
  'AUDIO_STARTED',
  'AUDIO_ENDED',
  'BARGE_IN',
  'ABORTED',
  'FAILED',
  'RECOVERED',
  'RESET'
]

type Manifest = {
  model: string
  model_sha256: string
  quint: string
  seed: string
  traces: { file: string; states: number; sha256: string }[]
}

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
const manifest = JSON.parse(readFileSync(new URL('manifest.json', TRACES), 'utf8')) as Manifest
const traces = manifest.traces.map((entry) => ({ ...entry, text: readFileSync(new URL(entry.file, TRACES), 'utf8') }))

/** A machine under replay, with what it has been sent and how often it notified. */
type Driven = { readonly machine: ConversationMachine; sent: number; notified: number }

/** Drives a machine through the replay; `make` lets a test hand it a machine with a planted bug. */
const machineAdapter = (make: () => ConversationMachine = () => new ConversationMachine()): Adapter<Driven> => ({
  init: () => {
    const driven: Driven = { machine: make(), sent: 0, notified: 0 }
    driven.machine.subscribe(() => {
      driven.notified += 1
    })
    return driven
  },
  apply: (driven, event) => {
    const { machine } = driven
    const before = machine.snapshot
    const accepted = machine.accepts(event.event)
    const returned = machine.send(event.event)
    driven.sent += 1
    const after = machine.snapshot
    // A throw here fails the replay at this step, with the message.
    if (returned !== after.state) throw new Error(`send returned ${returned}, but the machine is in ${after.state}`)
    if (accepted !== accepts(before.state, event.event)) throw new Error(`accepts(${event.event}) in ${before.state} is ${accepted}`)
    if (after.revision !== before.revision + (accepted ? 1 : 0)) throw new Error(`revision went from ${before.revision} to ${after.revision}`)
    if (after.revision + after.ignored !== driven.sent) throw new Error(`revision ${after.revision} plus ignored ${after.ignored} is not the ${driven.sent} events sent`)
    if (driven.notified !== after.revision) throw new Error(`the listener heard ${driven.notified} transitions for revision ${after.revision}`)
    if (machine.isSpeaking !== isSpeaking(after.state)) throw new Error(`isSpeaking is ${machine.isSpeaking} in ${after.state}`)
    if (machine.acceptsInput !== acceptsInput(after.state)) throw new Error(`acceptsInput is ${machine.acceptsInput} in ${after.state}`)
    return driven
  },
  project: (driven): State => ({ state: driven.machine.current, ignored: driven.machine.snapshot.ignored })
})

/** The shortest list of events from idle to `target`, found with the generated table. */
function pathTo(target: ConversationState): ConversationEvent[] {
  const paths = new Map<ConversationState, ConversationEvent[]>([[initial.state, []]])
  const queue: ConversationState[] = [initial.state]
  while (queue.length > 0) {
    const from = queue.shift()!
    for (const event of EVENTS) {
      const move = transition(from, event)
      if (move.tag === 'Go' && !paths.has(move.value)) {
        paths.set(move.value, [...paths.get(from)!, event])
        queue.push(move.value)
      }
    }
  }
  const path = paths.get(target)
  if (path === undefined) throw new Error(`${target} is not reachable from ${initial.state}`)
  return path
}

/** The cells of one row where a machine and the generated core disagree, with what differed. */
function rowDifferences(from: ConversationState, make: () => ConversationMachine = () => new ConversationMachine()): string[] {
  const differences: string[] = []
  for (const event of EVENTS) {
    const machine = make()
    for (const step of pathTo(from)) machine.send(step)
    let notified = 0
    machine.subscribe(() => {
      notified += 1
    })
    const before = machine.snapshot
    const expected = send({ state: from, ignored: before.ignored }, event)
    const legal = accepts(from, event)
    const said = machine.accepts(event)
    machine.send(event)
    const after = machine.snapshot
    const got = { state: after.state, ignored: after.ignored }
    const problems = [
      ...(expected === undefined || got.state !== expected.state || got.ignored !== expected.ignored
        ? [`went to ${JSON.stringify(got)}, the spec says ${JSON.stringify(expected)}`]
        : []),
      ...(said !== legal ? [`accepts() said ${said}`] : []),
      ...(after.revision !== before.revision + (legal ? 1 : 0) ? [`revision ${before.revision} became ${after.revision}`] : []),
      ...(notified !== (legal ? 1 : 0) ? [`notified ${notified} times`] : [])
    ]
    if (problems.length > 0) differences.push(`${from} ${event}: ${problems.join('; ')}`)
  }
  return differences
}

describe('the committed traces', () => {
  it('were written from the current model, and are the files the manifest lists', () => {
    expect(manifest.model).toBe('spec/conversation/conversation.qnt')
    expect(sha256(readFileSync(MODEL)), 'the model changed: run agentctl spec traces again').toBe(manifest.model_sha256)
    const files = readdirSync(TRACES).filter((name) => name.endsWith('.itf.json'))
    expect(files.sort()).toEqual(manifest.traces.map((entry) => entry.file).sort())
    for (const trace of traces) expect(sha256(trace.text), trace.file).toBe(trace.sha256)
    expect(traces.length).toBeGreaterThan(0)
  })

  it.each(traces.map((trace) => [trace.file, trace] as const))('the generated core follows %s', (_file, trace) => {
    expect(replay(trace.text)).toEqual({ ok: true, steps: trace.states - 1 })
  })

  it.each(traces.map((trace) => [trace.file, trace] as const))('ConversationMachine follows %s', (_file, trace) => {
    expect(replay(trace.text, machineAdapter())).toEqual({ ok: true, steps: trace.states - 1 })
  })
})

describe('every cell of the table', () => {
  it.each(STATES.map((state) => [state] as const))('ConversationMachine agrees with the spec on every event in %s', (state) => {
    expect(rowDifferences(state)).toEqual([])
  })
})

describe('a planted implementation bug', () => {
  /** Forgets to count the events it ignores: the bug that makes dropped events invisible. */
  class UncountedMachine extends ConversationMachine {
    override send(event: ConversationEvent): ConversationState {
      return this.accepts(event) ? super.send(event) : this.current
    }
  }

  /** Lets a barge-in skip the settling state: the bug that froze an expression mid-word. */
  class SkipsSettlingMachine extends ConversationMachine {
    override send(event: ConversationEvent): ConversationState {
      return super.send(event === 'BARGE_IN' && this.current === 'speaking' ? 'AUDIO_ENDED' : event)
    }
  }

  it.each(traces.map((trace) => [trace.file, trace] as const))('fails the replay of %s at its first ignored event', (_file, trace) => {
    const states = parseItfTrace(trace.text).states.map((state) => decodeState(state))
    const first = states.findIndex((state, index) => index > 0 && state.ignored > states[index - 1].ignored)
    expect(first, 'this trace ignores no event').toBeGreaterThan(0)
    const result = replay(trace.text, machineAdapter(() => new UncountedMachine()))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.failure.index).toBe(first)
    expect(result.failure.reason).toMatch(/^apply threw: revision \d+ plus ignored \d+ is not the \d+ events sent$|^ignored differs/)
  })

  it('shows up in exactly the cell it changes', () => {
    const differences = STATES.flatMap((state) => rowDifferences(state, () => new SkipsSettlingMachine()))
    expect(differences).toEqual([
      'speaking BARGE_IN: went to {"state":"idle","ignored":0}, the spec says {"state":"interrupted","ignored":0}'
    ])
  })
})
