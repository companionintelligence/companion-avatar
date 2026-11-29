// The conversation machine: what the companion is doing, and how many events arrived
// in a state that does not take them. spec/conversation/conversation.md holds the
// stories and names the rules below; agentctl spec gen turns this model into
// packages/engine/src/conversation/gen/, and ConversationMachine.ts runs on that core.
//
// The table is total: an event that a state's row does not name is ignored and
// counted, never refused, so send is enabled in every state and nothing throws.
module conversation {
  /// The states a conversation can be in.
  type ConversationState = idle | listening | thinking | speaking | interrupted | failed

  /// The events the shell sends to the machine.
  type ConversationEvent =
    | MIC_OPENED
    | SPEECH_DETECTED
    | MIC_CLOSED
    | USER_SUBMITTED
    | RESPONSE_STARTED
    | AUDIO_STARTED
    | AUDIO_ENDED
    | BARGE_IN
    | ABORTED
    | FAILED
    | RECOVERED
    | RESET

  /// One cell of the table: go to a state, or ignore the event.
  type Move = Go(ConversationState) | Ignore

  /// The legal moves, one row per state. If a behaviour is not expressible here, the
  /// behaviour is wrong, not the table.
  pure def transition(s: ConversationState, e: ConversationEvent): Move = match s {
    | idle => match e {
        | MIC_OPENED => Go(listening)
        | USER_SUBMITTED => Go(thinking)
        | FAILED => Go(failed)
        | RESET => Go(idle)
        | _ => Ignore
      }
    | listening => match e {
        | SPEECH_DETECTED => Go(listening)
        | USER_SUBMITTED => Go(thinking)
        | MIC_CLOSED => Go(idle)
        | ABORTED => Go(idle)
        | FAILED => Go(failed)
        | RESET => Go(idle)
        | _ => Ignore
      }
    | thinking => match e {
        | RESPONSE_STARTED => Go(thinking)
        | AUDIO_STARTED => Go(speaking)
        // A reply with no audio (TTS off, or a silent install) still completes.
        | AUDIO_ENDED => Go(idle)
        | BARGE_IN => Go(interrupted)
        | ABORTED => Go(interrupted)
        | FAILED => Go(failed)
        | RESET => Go(idle)
        | _ => Ignore
      }
    | speaking => match e {
        // Sentence-chunked TTS starts several clips inside one turn.
        | AUDIO_STARTED => Go(speaking)
        | AUDIO_ENDED => Go(idle)
        | BARGE_IN => Go(interrupted)
        | ABORTED => Go(interrupted)
        | FAILED => Go(failed)
        | RESET => Go(idle)
        | _ => Ignore
      }
    // Interruption is a settling state, not a resting one: the audio graph and the
    // face's speech layer both need an explicit release before the next turn, and
    // skipping it is what froze an expression mid-word.
    | interrupted => match e {
        | AUDIO_ENDED => Go(idle)
        | MIC_OPENED => Go(listening)
        | USER_SUBMITTED => Go(thinking)
        | ABORTED => Go(idle)
        | RESET => Go(idle)
        | FAILED => Go(failed)
        | _ => Ignore
      }
    | failed => match e {
        | RECOVERED => Go(idle)
        | RESET => Go(idle)
        | USER_SUBMITTED => Go(thinking)
        | MIC_OPENED => Go(listening)
        | _ => Ignore
      }
  }

  /// Whether the table takes an event in a state.
  pure def accepts(s: ConversationState, e: ConversationEvent): bool = {
    val move = transition(s, e)
    match move {
      | Go(_) => true
      | Ignore => false
    }
  }

  // The two state sets of ConversationMachine.ts are predicates here: LemmaScript 0.6.14
  // types a set literal of a string union as a set of strings, which Dafny rejects.

  /// Whether speech drives the avatar's mouth in a state.
  pure def isSpeaking(s: ConversationState): bool = s == speaking

  /// Whether a new user turn may begin in a state without an explicit reset.
  pure def acceptsInput(s: ConversationState): bool =
    s == idle or s == listening or s == interrupted or s == failed

  var state: ConversationState
  /// Events dropped as illegal for the state they arrived in.
  var ignored: int

  action init = all {
    state' = idle,
    ignored' = 0,
  }

  /// One event from the shell. A legal event moves the state; an illegal one leaves it
  /// and adds one to the ignored counter.
  action send(event: ConversationEvent): bool = {
    val move = transition(state, event)
    all {
      state' = match move {
        | Go(target) => target
        | Ignore => state
      },
      ignored' = match move {
        | Go(_) => ignored
        | Ignore => ignored + 1
      },
    }
  }

  // ── The environment ──────────────────────────────────────────────────────────────

  /// Every state, for the laws.
  pure val STATES: Set[ConversationState] = Set(idle, listening, thinking, speaking, interrupted, failed)

  /// Every event the shell can send.
  pure val EVENTS: Set[ConversationEvent] = Set(
    MIC_OPENED, SPEECH_DETECTED, MIC_CLOSED, USER_SUBMITTED, RESPONSE_STARTED, AUDIO_STARTED,
    AUDIO_ENDED, BARGE_IN, ABORTED, FAILED, RECOVERED, RESET,
  )

  /// How many illegal events one run may send. The table never reads the counter, so a
  /// run with more illegal events passes through the same states with a larger count.
  /// The bound keeps TLC's state space finite: 6 states times 21 counts.
  pure val MAX_IGNORED: int = 20

  /// What the shell may send next: any event while the run has illegal ones to spend,
  /// then only events that the current state takes. RESET is taken everywhere, so a
  /// run never stops.
  def offered: Set[ConversationEvent] =
    if (ignored < MAX_IGNORED) EVENTS else EVENTS.filter(e => accepts(state, e))

  // Quint's --mbt names the action taken under any { }, so a trace says send, not step.
  action step = any {
    nondet event = offered.oneOf()
    send(event),
  }

  // ── Always rules ─────────────────────────────────────────────────────────────────

  val ignoredNonNegative: bool = ignored >= 0

  // ── Sometimes rules ──────────────────────────────────────────────────────────────

  val listeningReached: bool = state == listening

  val thinkingReached: bool = state == thinking

  val speakingReached: bool = state == speaking

  val interruptedReached: bool = state == interrupted

  val failedReached: bool = state == failed

  val eventIgnored: bool = ignored > 0

  // ── Step rules (TLC) ─────────────────────────────────────────────────────────────

  temporal ignoredNeverDrops = always((next(ignored) >= ignored).orKeep((state, ignored)))

  temporal ignoredEventKeepsState = always(
    (next(ignored) != ignored implies (next(ignored) == ignored + 1 and next(state) == state)).orKeep((state, ignored))
  )

  temporal bargeInInterrupts = always(
    ((state == speaking and send(BARGE_IN)) implies next(state) == interrupted).orKeep((state, ignored))
  )

  temporal audioEndEndsTurn = always(
    (((state == thinking or state == speaking) and send(AUDIO_ENDED)) implies next(state) == idle).orKeep((state, ignored))
  )

  temporal speechReleasedBeforeNextTurn = always(
    (state == speaking implies not(next(state) == listening or next(state) == thinking)).orKeep((state, ignored))
  )

  // ── leadsTo rule (TLC) ───────────────────────────────────────────────────────────

  /// A turn under way: thinking, speaking, or settling after an interruption.
  val turnUnderWay: bool = state == thinking or state == speaking or state == interrupted

  /// The fairness the shell owes the machine: while a turn is under way, it reports the
  /// end of the reply's audio, or the end of a reply that had none, as AUDIO_ENDED.
  action replyEnds = all {
    turnUnderWay,
    offered.contains(AUDIO_ENDED),
    send(AUDIO_ENDED),
  }

  temporal turnsComeToRest = weakFair(replyEnds, (state, ignored)) implies leadsTo(turnUnderWay, not(turnUnderWay))

  // ── Laws (proved for every state) ────────────────────────────────────────────────

  pure def resetFromAnywhere(s: ConversationState): bool = transition(s, RESET) == Go(idle)

  pure def failureFromAnyWork(s: ConversationState): bool = s != failed implies transition(s, FAILED) == Go(failed)

  pure def recoveryOnlyFromFailed(s: ConversationState): bool =
    (accepts(s, RECOVERED) iff s == failed) and (s == failed implies transition(s, RECOVERED) == Go(idle))

  pure def inputMatchesTable(s: ConversationState): bool =
    acceptsInput(s) iff transition(s, USER_SUBMITTED) == Go(thinking)

  pure def speechCanBeReleased(s: ConversationState): bool =
    isSpeaking(s) implies (transition(s, AUDIO_ENDED) == Go(idle) and transition(s, BARGE_IN) == Go(interrupted))

  // ── Story runs (quint test) ──────────────────────────────────────────────────────

  run fullTurnTest =
    init
      .then(send(MIC_OPENED)).expect(state == listening)
      .then(send(SPEECH_DETECTED)).expect(state == listening)
      .then(send(USER_SUBMITTED)).expect(state == thinking)
      .then(send(RESPONSE_STARTED)).expect(state == thinking)
      .then(send(AUDIO_STARTED)).expect(state == speaking)
      .then(send(AUDIO_STARTED)).expect(state == speaking)
      .then(send(AUDIO_ENDED)).expect(state == idle and ignored == 0)

  run bargeInWhileSpeakingTest =
    init
      .then(send(USER_SUBMITTED))
      .then(send(AUDIO_STARTED))
      .then(send(BARGE_IN)).expect(state == interrupted)
      .then(send(AUDIO_ENDED)).expect(state == idle)
      .then(send(USER_SUBMITTED))
      .then(send(AUDIO_STARTED))
      .then(send(BARGE_IN))
      .then(send(USER_SUBMITTED)).expect(state == thinking and ignored == 0)

  run replyWithNoAudioTest =
    init
      .then(send(USER_SUBMITTED))
      .then(send(RESPONSE_STARTED))
      .then(send(AUDIO_ENDED)).expect(state == idle and ignored == 0)

  run failureMidUtteranceTest =
    init
      .then(send(USER_SUBMITTED))
      .then(send(AUDIO_STARTED))
      .then(send(FAILED)).expect(state == failed)
      .then(send(AUDIO_ENDED)).expect(state == failed and ignored == 1)

  run recoveryTest =
    init
      .then(send(FAILED))
      .then(send(RECOVERED)).expect(state == idle)
      .then(send(FAILED))
      .then(send(USER_SUBMITTED)).expect(state == thinking)
      .then(send(FAILED))
      .then(send(MIC_OPENED)).expect(state == listening and ignored == 0)

  run resetFromAnywhereTest =
    init
      .then(send(MIC_OPENED))
      .then(send(RESET)).expect(state == idle)
      .then(send(USER_SUBMITTED))
      .then(send(AUDIO_STARTED))
      .then(send(RESET)).expect(state == idle)
      .then(send(FAILED))
      .then(send(RESET)).expect(state == idle and ignored == 0)

  run lateEventsIgnoredTest =
    init
      .then(send(AUDIO_ENDED)).expect(state == idle and ignored == 1)
      .then(send(MIC_OPENED))
      .then(send(MIC_OPENED)).expect(state == listening and ignored == 2)
      .then(send(USER_SUBMITTED))
      .then(send(MIC_CLOSED)).expect(state == thinking and ignored == 3)
}
