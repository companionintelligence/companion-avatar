import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/macos-bundle-permissions.sh', import.meta.url));
const skip = process.platform === 'win32';
const mode = name => statSync(name).mode & 0o777;

test('root-installed Mac payload can be read and executed after a private build', { skip }, t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-modes-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const app = path.join(dir, 'Companion Avatar.app');
  const folder = path.join(app, 'Contents', 'MacOS');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const binary = path.join(folder, 'June');
  const data = path.join(app, 'Contents', 'Info.plist');
  const outside = path.join(dir, 'unrelated');
  for (const file of [binary, data, outside]) writeFileSync(file, '', { mode: 0o600 });
  chmodSync(binary, 0o700);
  symlinkSync(outside, path.join(app, 'link'));
  execFileSync('bash', [script, app]);
  assert.equal(mode(app), 0o755);
  assert.equal(mode(folder), 0o755);
  assert.equal(mode(binary), 0o755);
  assert.equal(mode(data), 0o644);
  assert.equal(mode(outside), 0o600);
});

test('refuses symlink roots and non-app directories', { skip }, t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-root-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const link = path.join(dir, 'Other.app');
  symlinkSync(dir, link);
  for (const input of [dir, link]) assert.equal(spawnSync('bash', [script, input]).status, 2);
  assert.equal(mode(dir), 0o700);
});
