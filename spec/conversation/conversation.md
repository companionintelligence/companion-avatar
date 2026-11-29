---
id: conversation
title: "ConversationMachine: the transition table is total, illegal events are counted, and no turn is left thinking or interrupted"
kind: state-machine
status: conformance
gate: advisory
model: conversation.qnt
gen: [ts, effect, react]
gen_dir: packages/engine/src/conversation/gen
traces: packages/engine/src/conversation/traces
covers:
  - packages/engine/src/conversation/**
docs: [TESTING.md]
target: AV-1
proof: true
check: [pnpm, run, --silent, spec:conversation]
timeout_seconds: 900
notes: >-
  The model keeps the state and the ignored counter. ConversationMachine also counts
  accepted events in revision; the replay test checks that revision plus ignored equals
  the events sent. MAX_IGNORED bounds the illegal events of one run so that TLC's state
  space is finite; the generated core has no bound. The leadsTo rule assumes the shell
  reports AUDIO_ENDED while a turn is under way. toDisplayStatus is presentation and
  stays hand-written in ConversationMachine.ts.
---

# Conversation

What the companion is doing: one machine for the states a conversation can be in. The
shell (the apps' sensors, useAgent) raises events and the machine decides. Transitions
are a total function of state and event. An event that is not legal in the current state
is ignored and counted, never thrown, because a UI event that arrives one frame late must
not crash a render loop.

## Stories

- **S1** As a user, I open the microphone, speak, submit, and hear the reply; when its
  audio ends the companion is idle again. Sentence-chunked speech starts several clips in
  one turn, and each clip keeps the companion speaking.
- **S2** As a user, I can interrupt the companion while it speaks or thinks. It moves to
  interrupted, a settling state, and returns to idle when its audio is released; I can also
  start the next turn straight from there.
- **S3** As a user of a silent install, with speech output off, a reply with no audio still
  ends the turn: the end of the reply returns the companion to idle instead of leaving it
  thinking.
- **S4** When an utterance fails mid-flight, while listening, thinking or speaking, the
  conversation moves to failed, and a late end of audio does not hide the failure.
- **S5** From failed, the companion recovers to idle, or I retry at once by submitting or
  opening the microphone, without a reset.
- **S6** A reset returns the conversation to idle from any state.
- **S7** An event that arrives late, in a state that does not take it, is ignored and
  counted. It never throws and never changes the state, and the count is what a test or
  the debug overlay reads.

## Rules

- **always** `ignoredNonNegative`: The ignored counter is never negative.
- **sometimes** `listeningReached`: Some run opens the microphone.
- **sometimes** `thinkingReached`: Some run submits a turn.
- **sometimes** `speakingReached`: Some run speaks a reply.
- **sometimes** `interruptedReached`: Some run is interrupted.
- **sometimes** `failedReached`: Some run fails.
- **sometimes** `eventIgnored`: Some run ignores a late event and counts it.
- **step** `ignoredNeverDrops`: No step lowers the ignored counter.
- **step** `ignoredEventKeepsState`: When a step counts an event as ignored, it adds exactly one and leaves the state as it was.
- **step** `bargeInInterrupts`: BARGE_IN while speaking moves to interrupted, not straight to idle.
- **step** `audioEndEndsTurn`: AUDIO_ENDED while thinking or speaking returns to idle, so a reply with or without audio completes.
- **step** `speechReleasedBeforeNextTurn`: No step goes from speaking straight to listening or thinking; the speech is released first.
- **leadsTo** `turnsComeToRest`: If the shell keeps reporting AUDIO_ENDED while a turn is under way, every turn that is thinking, speaking or interrupted comes to rest in idle, listening or failed.
- **law** `resetFromAnywhere`: RESET is legal in every state and returns to idle.
- **law** `failureFromAnyWork`: FAILED moves every state but failed to failed.
- **law** `recoveryOnlyFromFailed`: Only failed takes RECOVERED, and it returns to idle.
- **law** `inputMatchesTable`: A state accepts input exactly when USER_SUBMITTED starts a turn there.
- **law** `speechCanBeReleased`: In every state where speech drives the mouth, AUDIO_ENDED returns to idle and BARGE_IN moves to interrupted.

## Notes

The model is `conversation.qnt`. `transition(s, e)` is the table that
ConversationMachine.ts used to hold, cell for cell, and `send` is the machine's `send`.
The generated core in `packages/engine/src/conversation/gen/` is what the machine runs;
the machine keeps its public API, its revision counter and its listeners.

How each rule is checked:

- always and sometimes: seeded `quint run` with an explicit `--max-samples`.
- step and leadsTo: TLC over all reachable states (126: six states times counts 0 to 20).
- laws: LemmaScript proves them, with the invariants, for every state and event;
  `spec:conversation` also evaluates them over all six states in Quint.
- The stories: each has a run in the model (`fullTurnTest` and the rest), run by
  `quint test`.
- The planted bugs in `planted-bugs.json` must each fail the rules they name.
- Conformance: `packages/engine/src/conversation/conversation.conformance.node.test.ts`
  replays the traces in `packages/engine/src/conversation/traces/` against the generated
  core and against ConversationMachine, comparing the state and the ignored count after
  every step.

A full turn is a path, not a state: idle after a turn and idle at the start are the same
state, so no sometimes rule can witness one. `fullTurnTest` walks it, and
`speakingReached`, `audioEndEndsTurn` and `turnsComeToRest` together say that a turn
that speaks can complete.

The fairness in `turnsComeToRest` is a promise the shell makes: while a turn is under
way, it eventually reports AUDIO_ENDED, either when the reply's audio stops or when a
reply that had no audio is done. Without it a turn can stay thinking forever, which is
the bug the machine was written to end.
