# Engine Pure Functions

Formal rules for the pure engine helpers in `packages/core/src/services/`: conversation history budgeting (`historyBudget.ts`), streamed breath splitting (`breathSplit.ts`), and inline gesture/emote cue parsing (`inlineCues.ts`).

## Story: Context window budgeting

> As a user talking to the companion, conversation history stays inside the model's context budget while preserving system prompts and never leaving an orphaned leading tool turn.

### System prompts stay pinned and trimmed history never starts on a tool turn

All `system` messages are preserved regardless of budget, non-system turns are kept from the newest end backward (retaining at least the newest non-system turn unless it is an orphaned `tool` message), and any leading `tool` turn after trimming is dropped.

```quint
type EngineState = {
  systemCount: int,
  nonSystemCount: int,
  leadingIsTool: bool,
  usedTokens: int,
  budgetTokens: int,
  bufferLen: int,
  minBreathLen: int,
  closedBreaths: int,
  speakableChars: int,
  knownCues: int,
  unknownCues: int,
  heldChars: int,
}

pure val initial: EngineState = {
  systemCount: 1,
  nonSystemCount: 0,
  leadingIsTool: false,
  usedTokens: 10,
  budgetTokens: 80,
  bufferLen: 0,
  minBreathLen: 20,
  closedBreaths: 0,
  speakableChars: 0,
  knownCues: 0,
  unknownCues: 0,
  heldChars: 0,
}

pure def canBudgetTurn(s: EngineState, turnTokens: int): bool =
  s.systemCount >= 1 and turnTokens >= 0

pure def budgetTurn(s: EngineState, turnTokens: int, startsWithTool: bool): EngineState =
  if (s.usedTokens + turnTokens <= s.budgetTokens) {
    ...s,
    nonSystemCount: s.nonSystemCount + 1,
    leadingIsTool: if (s.nonSystemCount == 0 and startsWithTool) false else s.leadingIsTool,
    usedTokens: s.usedTokens + turnTokens,
  } else {
    ...s,
    nonSystemCount: if (startsWithTool) 0 else 1,
    leadingIsTool: false,
    usedTokens: 10 + (if (startsWithTool) 0 else turnTokens),
  }

pure def alwaysSystemPinned(s: EngineState): bool =
  s.systemCount >= 1

pure def alwaysNoLeadingTool(s: EngineState): bool =
  not(s.leadingIsTool)

pure def sometimesHistoryTrimmed(s: EngineState): bool =
  s.nonSystemCount > 0 and s.usedTokens <= s.budgetTokens

pure def lawEstimateTokensNonNegative(chars: int): bool =
  chars < 0 or ((chars + 3) / 4) >= 0
```

## Story: Streaming breath chunking

> As a listener hearing TTS speech, streamed reply fragments buffer until reaching the minimum breath length before splitting at sentence or clause punctuation, and `finish()` flushes any remaining non-whitespace text.

### Breaths wait for minimum length before closing at punctuation

While the buffered prefix is shorter than `minBreathLen`, punctuation in incoming fragments does not emit a breath; once the buffer reaches `minBreathLen`, the first `[.,!?]` closes the breath and leaves the remainder buffered until `finish()`.

```quint
pure def canPushBreathFragment(s: EngineState, fragLen: int): bool =
  fragLen >= 0 and s.minBreathLen > 0

pure def pushBreathFragment(s: EngineState, fragLen: int, hasPunct: bool): EngineState =
  if (s.bufferLen >= s.minBreathLen and hasPunct) {
    ...s,
    bufferLen: 0,
    closedBreaths: s.closedBreaths + 1,
  } else {
    ...s,
    bufferLen: s.bufferLen + fragLen,
  }

pure def finishBreathStream(s: EngineState): EngineState =
  if (s.bufferLen > 0) {
    ...s,
    bufferLen: 0,
    closedBreaths: s.closedBreaths + 1,
  } else {
    s
  }

pure def alwaysBreathCountsNonNegative(s: EngineState): bool =
  s.closedBreaths >= 0 and s.bufferLen >= 0

pure def sometimesBreathClosed(s: EngineState): bool =
  s.closedBreaths > 0
```

## Story: Inline gesture and emote cue parsing

> As an embodied companion, `[gesture:NAME]` and `[emote:NAME]` tags are stripped from spoken output, matched case-insensitively against the catalog at their exact speakable character offset, and held across chunk splits until closed or released on `finish()`.

### Valid tags emit at speakable character offsets and unclosed tags flush as literal text

Known tags record an offset equal to the cumulative speakable characters emitted before them; unknown tags are suppressed from speech without firing cues; partial tag prefixes are held across fragments and flushed literally if still unclosed at `finish()`.

```quint
pure def canEmitKnownCue(s: EngineState, addedChars: int): bool =
  addedChars >= 0 and s.speakableChars >= 0

pure def emitKnownCue(s: EngineState, addedChars: int): EngineState =
  { ...s, speakableChars: s.speakableChars + addedChars, knownCues: s.knownCues + 1, heldChars: 0 }

pure def canSuppressUnknownCue(s: EngineState, addedChars: int): bool =
  addedChars >= 0 and s.speakableChars >= 0

pure def suppressUnknownCue(s: EngineState, addedChars: int): EngineState =
  { ...s, speakableChars: s.speakableChars + addedChars, unknownCues: s.unknownCues + 1, heldChars: 0 }

pure def canHoldPartialCue(s: EngineState, partialLen: int): bool =
  partialLen >= 0 and s.heldChars >= 0

pure def holdPartialCue(s: EngineState, partialLen: int): EngineState =
  { ...s, heldChars: s.heldChars + partialLen }

pure def flushCueParser(s: EngineState): EngineState =
  { ...s, speakableChars: s.speakableChars + s.heldChars, heldChars: 0 }

pure def alwaysCueCountersNonNegative(s: EngineState): bool =
  s.speakableChars >= 0 and s.knownCues >= 0 and s.unknownCues >= 0 and s.heldChars >= 0

pure def sometimesCuesClassified(s: EngineState): bool =
  s.knownCues > 0 and s.unknownCues > 0
```
