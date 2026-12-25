// spec/conversation/rules.md, "Ignored events never go negative or drop"

import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ConversationMachine, toDisplayStatus } from './ConversationMachine.ts';

test('ConversationMachine preserves non-negative monotonic ignored count on illegal events', () => {
  const machine = new ConversationMachine();
  assert.equal(machine.state, 'idle');
  assert.equal(machine.ignored, 0);

  // AUDIO_ENDED is ignored in idle and must keep state idle while bumping ignored.
  assert.equal(machine.send('AUDIO_ENDED'), 'idle');
  assert.equal(machine.ignored, 1);

  assert.equal(machine.send('MIC_OPENED'), 'listening');
  assert.equal(toDisplayStatus(machine.state), 'listening');
  assert.equal(machine.ignored, 1);

  assert.equal(machine.send('USER_SUBMITTED'), 'thinking');
  assert.equal(machine.send('BARGE_IN'), 'interrupted');
  // Interruption flattens to idle in display status while keeping internal state.
  assert.equal(toDisplayStatus(machine.state), 'idle');
  assert.equal(machine.send('AUDIO_ENDED'), 'idle');
});
