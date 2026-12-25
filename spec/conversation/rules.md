# Conversation Rules

## Story: Conversation turn lifecycle

> As a user talking to the companion, each voice or text turn transitions cleanly through listening, thinking, speaking, and settled idle states while ignoring and counting out-of-order events.

### Ignored events never go negative or drop

Illegal events increment the ignored counter monotonically and leave the active state unchanged.

```quint
type TurnState = Idle | Listening | Thinking | Speaking | Interrupted | Failed

type TurnSnapshot = {
  state: TurnState,
  ignored: int,
}

pure val initial: TurnSnapshot = {
  state: Idle,
  ignored: 0,
}

pure def canStartListening(s: TurnSnapshot): bool =
  s.state == Idle or s.state == Interrupted or s.state == Failed

pure def startListening(s: TurnSnapshot): TurnSnapshot =
  { ...s, state: Listening }

pure def ignoreEvent(s: TurnSnapshot): TurnSnapshot =
  { ...s, ignored: s.ignored + 1 }

pure def alwaysIgnoredNonNegative(s: TurnSnapshot): bool =
  s.ignored >= 0

pure def stepIgnoredNeverDrops(before: TurnSnapshot, after: TurnSnapshot): bool =
  after.ignored >= before.ignored

pure def sometimesListening(s: TurnSnapshot): bool =
  s.state == Listening
```
