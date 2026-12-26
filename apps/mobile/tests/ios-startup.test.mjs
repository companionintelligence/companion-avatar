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

function subscribe(url = 'capacitor://localhost/', mounted = false) {
  const script = source.match(/let studioReady = #"""([\s\S]*?)"""#/);
  assert.ok(script, 'Missing isolated studio readiness observer');
  const calls = [];
  let listener, stopped = false;
  const document = {
    querySelector(selector) {
      assert.equal(selector, '#root .app-container');
      return mounted ? {} : null;
    }
  };
  class MutationObserver {
    constructor(check) { listener = check; }
    observe(target, options) {
      assert.equal(target, document);
      assert.ok(options.subtree && options.childList);
    }
    disconnect() { stopped = true; }
  }
  const window = { webkit: { messageHandlers: {
    avatarStudioReady: { postMessage(message) { calls.push(message); } }
  } } };
  vm.runInNewContext(script[1], { window, location: new URL(url), document, MutationObserver });
  return {
    calls,
    mutate(isApp) { mounted = isApp; if (!stopped) listener?.(); },
    stopped: () => stopped
  };
}

test('only the mounted app removes the startup cover, including an early React commit', () => {
  const waiting = subscribe();
  waiting.mutate(false);
  assert.deepEqual(waiting.calls, []);
  waiting.mutate(true);
  waiting.mutate(true);
  assert.deepEqual(waiting.calls, ['mounted']);
  assert.ok(waiting.stopped());
  assert.deepEqual(subscribe(undefined, true).calls, ['mounted']);
});

test('the readiness signal is isolated from other pages, frames and page scripts', () => {
  for (const url of ['https://localhost/', 'capacitor://other/']) {
    const foreign = subscribe(url, true);
    foreign.mutate(true);
    assert.deepEqual(foreign.calls, []);
  }
  assert.match(source, /forMainFrameOnly: true, in: \.defaultClient/);
  assert.match(source, /message\.frameInfo\.isMainFrame/);
  assert.match(source, /message\.webView === controller\?\.webView/);
  assert.match(source, /removeScriptMessageHandler\(forName: "avatarStudioReady", contentWorld: \.defaultClient\)/);
});

test('only the initial, bundled local page can skip the custom scheme round trip', () => {
  assert.match(source, /config\.appLocation\.standardizedFileURL\.path == folder\.standardizedFileURL\.path/);
  assert.match(source, /config\.appStartPath == nil/);
  assert.match(source, /guard let file = initialDocument[^]*?initialDocument = nil[^]*?request\.httpMethod == "GET"/);
  assert.match(source, /url\.absoluteString == "capacitor:\/\/localhost" \|\| url\.absoluteString == "capacitor:\/\/localhost\/"/);
  assert.match(source, /try\? Data\(contentsOf: file\) else \{[^]*?return super\.load\(request\)/);
  assert.match(source, /super\.load\(html, mimeType: "text\/html", characterEncodingName: "utf-8", baseURL: url\)/);
});
