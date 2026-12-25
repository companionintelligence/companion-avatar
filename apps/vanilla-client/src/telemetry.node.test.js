import { afterEach, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  setTag: vi.fn(),
  browserTracingIntegration: vi.fn((options) => options),
}));
vi.mock('@sentry/browser', () => sentry);

afterEach(() => vi.unstubAllEnvs());

// Both would name the card that says where to find help, or a button on it.
it('reports neither how long a click took nor what was clicked before', async () => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://key@telemetry.test/1');
  const { initTelemetry } = await import('./telemetry.js');
  initTelemetry();

  expect(sentry.init).toHaveBeenCalledOnce();
  expect(sentry.init.mock.calls[0][0]).toMatchObject({ integrations: [{ enableInp: false }], maxBreadcrumbs: 0 });
});
