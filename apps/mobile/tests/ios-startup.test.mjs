import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../ios/App/App/SceneDelegate.swift', import.meta.url), 'utf8');
const launch = source.match(/let startupConfig = #"""([\s\S]*?)"""#/);
const cookie = '{"type":"CapacitorCookies.isEnabled"}';
const http = '{"type":"CapacitorHttp"}';

function start(url = 'capacitor://localhost/') {
  assert.ok(launch, 'Missing document-start configuration');
  const calls = [], timers = [];
  const prompt = (...args) => { calls.push(args); return 'native'; };
  const window = { prompt };
  vm.runInNewContext(launch[1], { window, location: new URL(url), setTimeout: (fn) => timers.push(fn) });
  return { window, prompt, calls, timers };
}

test('the two disabled-plugin queries avoid a synchronous iOS round trip and restore prompt', () => {
  const { window, prompt, calls } = start();
  assert.equal(window.prompt(cookie), 'false');
  assert.equal(window.prompt(http), 'false');
  assert.equal(window.prompt, prompt);
  assert.deepEqual(calls, []);
});

test('a dialog or an actual cookie operation always goes to the native implementation', () => {
  const { window, calls, timers, prompt } = start();
  assert.equal(window.prompt('question', 'default'), 'native');
  assert.equal(window.prompt('{"type":"CapacitorCookies.get"}'), 'native');
  assert.equal(window.prompt(http), 'false');
  assert.equal(window.prompt(http), 'native');
  assert.equal(calls.length, 3);
  timers[0]();
  assert.equal(window.prompt, prompt);
});

test('other origins do not install the startup helper', () => {
  for (const url of ['https://localhost/', 'capacitor://other/', 'https://example.org/']) {
    const { window, prompt } = start(url);
    assert.equal(window.prompt, prompt);
  }
});

test('the helper is main-frame only and leaves enabled plugins with Capacitor', () => {
  assert.match(source, /getPluginConfig\("CapacitorCookies"\).*getBoolean/);
  assert.match(source, /getPluginConfig\("CapacitorHttp"\).*getBoolean/);
  assert.match(source, /injectionTime: \.atDocumentStart, forMainFrameOnly: true/);
});

test('the startup script is installed after Capacitor replaces the content controller', () => {
  assert.match(source, /override func webView\(with frame:[^]*?if skipPluginProbes \{ installPluginFlags\(on: configuration\.userContentController\) \}[^]*?return super\.webView\(with:/);
});
