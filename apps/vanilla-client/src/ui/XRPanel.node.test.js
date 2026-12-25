// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('three/webgpu', () => ({
  CanvasTexture: class {},
  DoubleSide: 2,
  Mesh: class {
    position = { lerp() {} };
    lookAt() {}
  },
  MeshBasicMaterial: class {},
  PlaneGeometry: class {},
  Vector3: class {
    y = 0;
  },
}));

const { XRPanel } = await import('./XRPanel.js');

/** The panel in a headset, and what is written on it. */
function inVR() {
  const written = [];
  const listeners = {};
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect: () => written.splice(0),
    beginPath() {},
    roundRect() {},
    fill() {},
    stroke() {},
    measureText: (text) => ({ width: text.length * 13 }),
    fillText: (text, x, y) => written.push([text, y]),
  });
  const events = { on: (name, listener) => (listeners[name] = listener) };
  const panel = new XRPanel(
    { scene: { add() {} }, getHeadPose() {} },
    { getHeadWorldPosition() {} },
    events,
  );
  return {
    emit: (name, value) => listeners[name](value),
    seen: () => {
      panel.update({ presenting: true });
      return panel.mesh.visible ? written.map(([text]) => text).join(' ') : '';
    },
    lowest: () => Math.max(...written.map(([, y]) => y)),
  };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['performance'] }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('says at the start that an AI answers', () => {
  const { emit, seen } = inVR();
  expect(seen()).toBe('');
  emit('xr-start', { mode: 'immersive-vr' });
  expect(seen()).toContain('You are talking to an AI, not a person. It can be wrong.');
});

it('has the numbers to call for a minute, whatever is said meanwhile', () => {
  const { emit, seen, lowest } = inVR();
  emit('crisis-help', ['emergency']);
  emit('agent-state', 'thinking');
  emit('chat', { role: 'assistant', text: 'Please call 911.' });
  expect(seen()).toMatch(/^Call for help now: 911 in the US and Canada, .* 111 in New Zealand\.$/);
  expect(seen()).not.toContain('988');

  // A second danger adds to the first, and both have room.
  emit('crisis-help', ['despair']);
  expect(seen()).toMatch(/Call for help now: 911.*You can talk to someone now\..*988.*findahelpline\.com\.$/);
  expect(lowest()).toBeLessThan(240);

  vi.advanceTimersByTime(61_000);
  emit('agent-state', 'idle');
  expect(seen()).not.toContain('911 in the US');
});
