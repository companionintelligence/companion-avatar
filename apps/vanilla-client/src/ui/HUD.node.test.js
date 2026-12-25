// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';

import { loadConfig } from '../config.js';
import { EventBus } from '../core/EventBus.js';
import { HUD } from './HUD.js';

const page = readFileSync(`${process.cwd()}/apps/vanilla-client/index.html`, 'utf8');

describe('the card with the numbers to call', () => {
  let events;
  const open = (id) => !document.getElementById(id).closest('[hidden]');
  const parts = () => ['crisis-emergency', 'crisis-talk'].filter(open);

  beforeEach(() => {
    document.documentElement.innerHTML = page.slice(page.indexOf('<body'), page.indexOf('</body>'));
    events = new EventBus();
    new HUD(loadConfig(), events);
  });

  it.each([
    [['self-harm'], ['crisis-talk']],
    [['despair'], ['crisis-talk']],
    [['emergency'], ['crisis-emergency']],
    [['emergency', 'self-harm'], ['crisis-emergency', 'crisis-talk']],
  ])('has the part for %j', (dangers, wanted) => {
    expect(parts()).toEqual([]);
    events.emit('crisis-help', dangers);
    expect(parts()).toEqual(wanted);
  });

  it('keeps the first part when a second danger is told of, and closes both', () => {
    events.emit('crisis-help', ['emergency']);
    events.emit('crisis-help', ['despair']);
    expect(parts()).toEqual(['crisis-emergency', 'crisis-talk']);
    document.getElementById('crisis-close').click();
    expect(parts()).toEqual([]);
    expect(open('crisis-help')).toBe(false);
    events.emit('crisis-help', ['despair']);
    expect(parts()).toEqual(['crisis-talk']);
  });
});
