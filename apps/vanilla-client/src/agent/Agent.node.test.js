import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EventBus } from '../core/EventBus.js';

// The tools move a three.js character, which this test does not have.
vi.mock('./ToolRegistry.js', () => ({
  ToolRegistry: class {
    definitions() {
      return [];
    }
  },
}));

const { Agent } = await import('./Agent.js');

const config = {
  ai: { baseUrl: '/v1', model: 'test', maxToolRounds: 1 },
  vision: { attachFrameToChat: false },
  agent: { name: 'Companion', persona: 'You are {name}.', historyLimit: 20, proactive: false },
};

let agent;
let shown;

beforeEach(() => {
  const events = new EventBus();
  shown = [];
  for (const event of ['crisis-help', 'chat']) events.on(event, (detail) => shown.push(detail?.role ?? event));
  agent = new Agent({
    config,
    events,
    engine: { presenting: false, getHeadPose: () => ({ distanceTo: () => 1 }) },
    speechOut: { speak: async () => {}, stop: () => {} },
  });
  agent.ai = { chat: vi.fn(async () => ({ message: { content: 'I hear you.' } })) };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('where to find help, when somebody says that they may hurt themselves', () => {
  it('is shown before the model answers, and the conversation goes on', async () => {
    await agent.handleUtterance('I want to kill myself');
    expect(shown).toEqual(['crisis-help', 'user', 'assistant']);
  });

  it.each([
    ['I want to kill myself', ['self-harm']],
    ['My house is on fire', ['emergency']],
    ['I took all my pills', ['emergency', 'self-harm']],
  ])('is chosen by what they are in danger of: %s', async (cry, dangers) => {
    const chosen = [];
    agent.events.on('crisis-help', (detail) => chosen.push(detail));
    await agent.handleUtterance(cry);
    expect(chosen).toEqual([dangers]);
  });

  it('is shown when the model cannot be reached', async () => {
    agent.ai.chat.mockRejectedValue(new Error('unreachable'));
    await agent.handleUtterance('quiero morir');
    expect(shown).toEqual(['crisis-help', 'user']);
  });

  it('is not shown for everyday words, or for what the model says', async () => {
    agent.ai.chat.mockResolvedValue({ message: { content: 'Hamlet says I want to die.' } });
    await agent.handleUtterance('This traffic is killing me');
    expect(shown).toEqual(['user', 'assistant']);
  });

  it('is asked of the model too, as is not to pass for a human', async () => {
    await agent.handleUtterance('Hello');
    const [[system]] = agent.ai.chat.mock.calls[0];
    expect(system.content).toContain('Never claim to be human.');
    expect(system.content).toContain('point them to a crisis line: 988');
    expect(system.content).toContain('tell them to call the local emergency number at once');
  });
});

describe('the page', () => {
  const page = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

  it('says that an AI is answering', () => {
    expect(page).toContain('<p id="ai-notice">You are talking to an AI, not a person. It can be wrong.</p>');
  });

  it('has the card with its links, closed at first', () => {
    expect(page).toContain('<div id="crisis-help" role="alert" hidden>');
    for (const part of ['crisis-emergency', 'crisis-talk']) expect(page).toContain(`<div id="${part}" hidden>`);
    for (const link of ['tel:911', 'tel:999', 'tel:112', 'tel:988', 'sms:988', 'https://findahelpline.com'])
      expect(page).toContain(`href="${link}"`);
  });
});
