// spec/engine/index.md, "System prompts stay pinned and trimmed history never starts on a tool turn"
// spec/engine/index.md, "Breaths wait for minimum length before closing at punctuation"
// spec/engine/index.md, "Valid tags emit at speakable character offsets and unclosed tags flush as literal text"

import assert from 'node:assert/strict';
import { test } from 'vitest';
import { budgetHistory, estimateTokens, willTrim, type BudgetedMessage } from './conversation/historyBudget.ts';
import { createBreathSplitter, MIN_BREATH_LENGTH } from './llm/models/breathSplit.ts';
import { createCueParser, type CueEvent, type CueNames } from './cues/inlineCues.ts';

const msg = (role: BudgetedMessage['role'], content: string): BudgetedMessage => ({ role, content });
const tokens = (n: number): string => 'x'.repeat(n * 4);

const splitAll = (fragments: string[], minLength?: number): string[] => {
  const splitter = createBreathSplitter(minLength);
  const breaths: string[] = [];
  for (const fragment of fragments) {
    const breath = splitter.push(fragment);
    if (breath !== null) breaths.push(breath);
  }
  const tail = splitter.finish();
  if (tail !== null) breaths.push(tail);
  return breaths;
};

const parseAll = (fragments: string[], known: CueNames) => {
  const parser = createCueParser(known);
  let text = '';
  const cues: CueEvent[] = [];
  const unknown: CueEvent[] = [];
  for (const fragment of fragments) {
    const step = parser.push(fragment);
    text += step.text;
    cues.push(...step.cues);
    unknown.push(...step.unknown);
  }
  const tail = parser.finish();
  text += tail.text;
  cues.push(...tail.cues);
  unknown.push(...tail.unknown);
  return { text, cues, unknown };
};

test('historyBudget preserves system prompts, keeps newest turns, and drops orphaned leading tool turns', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('a'), 1);
  assert.equal(estimateTokens('abcd'), 1);
  assert.equal(estimateTokens('abcde'), 2);

  const history: BudgetedMessage[] = [
    msg('system', tokens(10)),
    msg('user', 'oldest ' + tokens(20)),
    msg('assistant', tokens(20)),
    msg('tool', tokens(20)),
    msg('user', 'newest ' + tokens(10)),
  ];

  const kept = budgetHistory(history, { contextTokens: 60, reserveForReply: 10 });
  assert.equal(kept[0]?.role, 'system');
  assert.equal(kept.filter((m) => m.role === 'system').length, 1);
  assert.notEqual(kept[1]?.role, 'tool');
  assert.ok(kept.some((m) => m.content.startsWith('newest ')));
  assert.ok(!kept.some((m) => m.content.startsWith('oldest ')));
  assert.equal(willTrim(history, { contextTokens: 60, reserveForReply: 10 }), true);

  // Oversized single turn is still kept, unless it is an orphaned tool turn.
  assert.equal(budgetHistory([msg('user', tokens(500))], { contextTokens: 40 }).length, 1);
  assert.deepEqual(budgetHistory([msg('tool', tokens(500))], { contextTokens: 40 }), []);

  // Default 25% reserve keeps non-system budget within 75% of contextTokens.
  const manyTurns = Array.from({ length: 12 }, () => msg('user', tokens(10)));
  const defaultKept = budgetHistory(manyTurns, { contextTokens: 100 });
  const totalUsed = defaultKept.reduce((sum, m) => sum + estimateTokens(m.content), 0);
  assert.ok(totalUsed <= 75);
});

test('breathSplit waits for MIN_BREATH_LENGTH before closing at punctuation and flushes losslessly', () => {
  assert.equal(MIN_BREATH_LENGTH, 20);

  const splitter = createBreathSplitter();
  assert.equal(splitter.push('Short.'), null);
  assert.equal(splitter.push(' Still <20.'), null);
  assert.equal(splitter.finish(), 'Short. Still <20.');
  assert.equal(splitter.finish(), null);

  const frags = [
    'This opening clause is long enough',
    '. Next comes a second clause, plus more.',
  ];
  assert.deepEqual(splitAll(frags), [
    'This opening clause is long enough.',
    ' Next comes a second clause, plus more.',
  ]);
  assert.equal(splitAll(frags).join(''), frags.join(''));

  const wsSplitter = createBreathSplitter(5);
  assert.equal(wsSplitter.push('   '), null);
  assert.equal(wsSplitter.finish(), null);
});

test('inlineCues strips tags, emits catalog spelling at speakable offsets, and preserves chunk invariance', () => {
  const catalog: CueNames = {
    gesture: ['Waving', 'Pointing-Forward'],
    emote: ['happy', 'sad'],
  };

  const reply = 'Sure, [gesture:waving] let me check [emote:Nope] now.';
  const whole = parseAll([reply], catalog);
  assert.deepEqual(whole, {
    text: 'Sure, let me check now.',
    cues: [{ offset: 6, kind: 'gesture', name: 'Waving' }],
    unknown: [{ offset: 19, kind: 'emote', name: 'Nope' }],
  });

  // Chunk invariance across single-character and multi-character splits.
  assert.deepEqual(parseAll([...reply], catalog), whole);
  for (let cut = 1; cut < reply.length; cut++) {
    assert.deepEqual(parseAll([reply.slice(0, cut), reply.slice(cut)], catalog), whole);
  }

  // Unclosed tag flushes literally at finish(); non-tag brackets emit immediately.
  const parser = createCueParser(catalog);
  assert.deepEqual(parser.push('Count [gesture:Waving'), { text: 'Count ', cues: [], unknown: [] });
  assert.deepEqual(parser.finish(), { text: '[gesture:Waving', cues: [], unknown: [] });
  assert.deepEqual(parseAll(['see a[0] and [x'], catalog), { text: 'see a[0] and [x', cues: [], unknown: [] });
});
