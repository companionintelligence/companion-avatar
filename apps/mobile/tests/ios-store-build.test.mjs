// scripts/ios-store-build.sh with xcodebuild replaced by a stub, on a copy of the project: its
// refusals, the settings it gives the archive, and that a signed run leaves the project file as it
// found it. The real archive runs in .github/workflows/mobile-release.yml.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const skip = process.platform === 'win32' ? 'bash script' : false;
const PBXPROJ = 'apps/mobile/ios/App/App.xcodeproj/project.pbxproj';

function rig(xcode = '27.2') {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-ios-build-'));
  for (const file of ['apps/mobile/scripts/ios-store-build.sh', 'scripts/xcode-manual-signing.mjs', PBXPROJ]) {
    mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    copyFileSync(path.join(repo, file), path.join(dir, file));
  }
  mkdirSync(path.join(dir, 'apps/mobile/ios/App/App/public'), { recursive: true });
  writeFileSync(path.join(dir, 'apps/mobile/ios/App/App/public/index.html'), '<!doctype html>');
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  // Records each call; an archive keeps a copy of the project as it was, then fails.
  writeFileSync(path.join(bin, 'xcodebuild'), `#!/bin/bash
echo "$*" >> "${dir}/calls.log"
if [[ "$1" == "-version" ]]; then printf 'Xcode ${xcode}\\nBuild version 1\\n'; exit 0; fi
cp "${dir}/${PBXPROJ}" "${dir}/at-archive.pbxproj"
exit 65
`);
  chmodSync(path.join(bin, 'xcodebuild'), 0o755);
  const run = (mode, env = {}) => spawnSync('bash', [path.join(dir, 'apps/mobile/scripts/ios-store-build.sh'), mode], {
    env: { PATH: `${bin}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}`, HOME: process.env.HOME, ...env },
    encoding: 'utf8'
  });
  const read = (file) => readFileSync(path.join(dir, file), 'utf8');
  return { run, read, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

const SIGNING = { APPLE_TEAM_ID: 'ABCDE12345', IOS_PROFILE_NAME: 'Avatar App Store' };

test('names what is missing before building anything', { skip }, () => {
  const { run, cleanup } = rig();
  try {
    assert.match(run('unsigned').stderr, /IOS_BUILD_NUMBER/);
    assert.match(run('signed', { IOS_BUILD_NUMBER: '7' }).stderr, /APPLE_TEAM_ID/);
    assert.match(run('upload', { IOS_BUILD_NUMBER: '7', ...SIGNING }).stderr, /APPSTORE_API_KEY_ID/);
    assert.match(run('store', { IOS_BUILD_NUMBER: '7' }).stderr, /usage/);
  } finally {
    cleanup();
  }
});

test('refuses an Xcode older than the App Store accepts', { skip }, () => {
  const { run, cleanup } = rig('16.4');
  try {
    const result = run('unsigned', { IOS_BUILD_NUMBER: '7' });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Xcode 26 or later/);
  } finally {
    cleanup();
  }
});

test('an unsigned archive turns signing off and sets the version numbers', { skip }, () => {
  const { run, read, cleanup } = rig('26.4');
  try {
    const result = run('unsigned', { IOS_BUILD_NUMBER: '484848', IOS_VERSION: '1.1' });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /April 2027/);
    const calls = read('calls.log');
    assert.match(calls, /CURRENT_PROJECT_VERSION=484848 .*MARKETING_VERSION=1\.1 CODE_SIGNING_ALLOWED=NO archive/);
    assert.equal(read('at-archive.pbxproj'), read(PBXPROJ));
  } finally {
    cleanup();
  }
});

test('a signed archive signs the app target manually and restores the project', { skip }, () => {
  const { run, read, cleanup } = rig();
  try {
    const before = read(PBXPROJ);
    const result = run('signed', { IOS_BUILD_NUMBER: '484848', ...SIGNING });
    assert.notEqual(result.status, 0);
    assert.match(read('at-archive.pbxproj'), /PROVISIONING_PROFILE_SPECIFIER = "Avatar App Store";/);
    assert.doesNotMatch(read('calls.log'), /CODE_SIGNING_ALLOWED=NO/);
    assert.equal(read(PBXPROJ), before);
  } finally {
    cleanup();
  }
});
