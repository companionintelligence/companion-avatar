// scripts/ios-store-build.sh with xcodebuild replaced by a stub, on a copy of the project: its
// refusals, the settings it gives the archive, what it asks of the archived app, and that a signed run
// leaves the project file as it found it. The real archive runs in .github/workflows/mobile-release.yml.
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

const PUBLIC = 'apps/mobile/ios/App/App/public';
const NOTICES = `${PUBLIC}/licenses/THIRD-PARTY-NOTICES.txt`;

/** `archived`: the files of the app an archive produces; without it, an archive fails. */
function rig(xcode = '27.2', { notices = true, archived } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-ios-build-'));
  for (const file of ['apps/mobile/scripts/ios-store-build.sh', 'scripts/xcode-manual-signing.mjs', PBXPROJ]) {
    mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    copyFileSync(path.join(repo, file), path.join(dir, file));
  }
  mkdirSync(path.join(dir, PUBLIC, 'licenses'), { recursive: true });
  writeFileSync(path.join(dir, PUBLIC, 'index.html'), '<!doctype html>');
  if (notices) writeFileSync(path.join(dir, NOTICES), 'notices');
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  const stub = (name, body) => {
    writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`);
    chmodSync(path.join(bin, name), 0o755);
  };
  const archive = archived
    ? `while [[ $# -gt 0 ]]; do if [[ "$1" == -archivePath ]]; then out="$2"; fi; shift; done
app="$out/Products/Applications/App.app"
for file in Info.plist ${archived.join(' ')}; do mkdir -p "$app/$(dirname "$file")" && touch "$app/$file"; done`
    : 'exit 65';
  // Records each call; an archive keeps a copy of the project as it was.
  stub('xcodebuild', `echo "$*" >> "${dir}/calls.log"
if [[ "$1" == "-version" ]]; then printf 'Xcode ${xcode}\\nBuild version 1\\n'; exit 0; fi
cp "${dir}/${PBXPROJ}" "${dir}/at-archive.pbxproj"
${archive}`);
  stub('plutil', `case "$2" in
  CFBundleIdentifier) echo com.companionintelligence.avatar ;;
  CFBundleShortVersionString) echo 1.1 ;;
  CFBundleVersion) echo 7 ;;
  *) echo x ;;
esac`);
  stub('ditto', 'touch "${@: -1}"');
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

test('builds nothing without the third-party notices in the web bundle', { skip }, () => {
  const { run, read, cleanup } = rig('27.2', { notices: false });
  try {
    const result = run('unsigned', { IOS_BUILD_NUMBER: '7' });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /third-party notices missing/);
    assert.throws(() => read('calls.log'));
  } finally {
    cleanup();
  }
});

test('refuses an archived app that lacks the notices, and takes one that has them', { skip }, () => {
  const app = ['PrivacyInfo.xcprivacy', 'public/index.html'];
  for (const [files, status, message] of [
    [app, 2, /the app carries no third-party notices/],
    [[...app, 'public/licenses/THIRD-PARTY-NOTICES.txt'], 0, /unsigned archive/]
  ]) {
    const { run, cleanup } = rig('27.2', { archived: files });
    try {
      const result = run('unsigned', { IOS_BUILD_NUMBER: '7' });
      assert.equal(result.status, status, result.stderr);
      assert.match(`${result.stdout}${result.stderr}`, message);
    } finally {
      cleanup();
    }
  }
});
