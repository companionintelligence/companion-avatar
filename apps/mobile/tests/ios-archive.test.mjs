// scripts/ios-archive.sh, the local archive, with xcodebuild replaced by a stub, on a copy of the
// script: what it needs in the web bundle before it archives anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const skip = process.platform === 'win32' ? 'bash script' : false;
const SCRIPT = 'apps/mobile/scripts/ios-archive.sh';
const PUBLIC = 'apps/mobile/ios/App/App/public';
const SIGNING = { APPLE_TEAM_ID: 'ABCDE12345', APPLE_APP_STORE_PROFILE: 'Avatar App Store' };

/** Runs the script with `files` in the synced web bundle; `calls` is what reached xcodebuild. */
function archive(files, args = [], env = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-ios-archive-'));
  try {
    mkdirSync(path.join(dir, path.dirname(SCRIPT)), { recursive: true });
    copyFileSync(path.join(repo, SCRIPT), path.join(dir, SCRIPT));
    for (const file of files) {
      mkdirSync(path.join(dir, PUBLIC, path.dirname(file)), { recursive: true });
      writeFileSync(path.join(dir, PUBLIC, file), 'x');
    }
    const bin = path.join(dir, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'xcodebuild'), `#!/bin/bash\necho "$*" >> "${dir}/calls.log"\n`);
    chmodSync(path.join(bin, 'xcodebuild'), 0o755);
    const run = spawnSync('bash', [path.join(dir, SCRIPT), ...args], {
      env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: dir, ...env },
      encoding: 'utf8'
    });
    const log = path.join(dir, 'calls.log');
    return { status: run.status, stderr: run.stderr, calls: existsSync(log) ? readFileSync(log, 'utf8') : '' };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('archives nothing without a web bundle, and says how to make one', { skip }, () => {
  const result = archive([], ['--unsigned']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /web bundle missing .* Run 'pnpm sync:ios' in apps\/mobile\./);
  assert.equal(result.calls, '');
});

test('archives nothing without the third-party notices, which a bare cap sync removes', { skip }, () => {
  for (const [args, env] of [[['--unsigned'], {}], [[], SIGNING]]) {
    const result = archive(['index.html'], args, env);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /third-party notices missing .* Run 'pnpm sync:ios' in apps\/mobile\./);
    assert.equal(result.calls, '');
  }
});

test('archives a web bundle that has its notices', { skip }, () => {
  const result = archive(['index.html', 'licenses/THIRD-PARTY-NOTICES.txt'], ['--unsigned']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.calls, /CODE_SIGNING_ALLOWED=NO .*archive/);
});
