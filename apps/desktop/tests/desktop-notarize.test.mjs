// The Developer ID script (scripts/desktop-notarize.sh) with Apple's tools replaced by stubs that
// record their calls, so the app and disk image paths are checked without a certificate or Apple.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/desktop-notarize.sh', import.meta.url));
const skip = process.platform === 'win32' ? 'the script is macOS only' : false;

function rig({ identity = true } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-notarize-'));
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  // A leaf from an authority that is not G2, for the certificate extraction to hand back.
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj',
    '/CN=Developer ID Certification Authority/OU=Apple Certification Authority/O=Apple Inc.',
    '-keyout', path.join(dir, 'key.pem'), '-outform', 'der', '-out', path.join(dir, 'cert.der')], { stdio: 'ignore' });
  const stub = (name, body) => {
    const file = path.join(bin, name);
    writeFileSync(file, `#!/bin/bash\necho "${name} $*" >> "${dir}/calls.log"\n${body}\n`);
    chmodSync(file, 0o755);
  };
  stub('uname', 'echo Darwin');
  stub('security', identity ? 'echo \'  1) 0000000000000000000000000000000000000000 "Developer ID Application: Test (TEAM000000)"\'' : ':');
  stub('codesign', `for a in "$@"; do case "$a" in --extract-certificates=*) cp "${dir}/cert.der" "\${a#*=}0" ;; esac; done`);
  stub('xcrun', 'case "$*" in "notarytool submit"*) echo \'{"status": "Accepted"}\' ;; esac');
  stub('spctl', ':');
  stub('ditto', 'touch "${@: -1}"');
  const env = {
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    HOME: process.env.HOME,
    APPLE_SIGNING_IDENTITY: 'Developer ID Application: Test (TEAM000000)',
    APPLE_API_KEY: 'KEYID', APPLE_API_ISSUER: 'issuer', APPLE_API_KEY_PATH: path.join(dir, 'key.p8')
  };
  const run = (target) => spawnSync('bash', [script, target], { env, encoding: 'utf8' });
  const calls = () => readFileSync(path.join(dir, 'calls.log'), 'utf8');
  return { dir, run, calls };
}

test('signs, notarizes and staples the app with the hardened runtime', { skip }, () => {
  const { dir, run, calls } = rig();
  try {
    const app = path.join(dir, 'Companion Avatar.app');
    mkdirSync(app);
    const result = run(app);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /issuer: CN=Developer ID Certification Authority, OU=Apple Certification Authority/);
    assert.match(result.stdout, /warning: .*2027-02-01/);
    assert.match(calls(), /codesign --force --options runtime --timestamp --entitlements .*Entitlements\.plist/);
    assert.match(calls(), /--sign 0{40} /);
    assert.match(calls(), /xcrun notarytool submit .*Companion Avatar\.zip --key /);
    assert.match(calls(), /xcrun stapler staple .*Companion Avatar\.app/);
    assert.match(calls(), /spctl --assess --type execute/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('signs, notarizes and staples a disk image', { skip }, () => {
  const { dir, run, calls } = rig();
  try {
    const dmg = path.join(dir, 'avatar-companion.dmg');
    copyFileSync(path.join(dir, 'cert.der'), dmg);
    const result = run(dmg);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(calls(), /--options runtime/);
    assert.match(calls(), /xcrun notarytool submit .*avatar-companion\.dmg --key /);
    assert.match(calls(), /spctl --assess --type open --context context:primary-signature/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('names what is missing and signs nothing without credentials', { skip }, () => {
  const { dir, calls } = rig({ identity: false });
  try {
    const result = spawnSync('bash', [script, '--check'], { env: { PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}` }, encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /APPLE_SIGNING_IDENTITY/);
    assert.doesNotMatch(calls(), /^codesign /m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('discovers a single identity and asks only for missing notary credentials', { skip }, () => {
  const { dir, calls } = rig();
  try {
    const env = { PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}` };
    const result = spawnSync('bash', [script, '--check'], { env, encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /missing: notary credentials/);
    assert.doesNotMatch(result.stderr, /missing: APPLE_SIGNING_IDENTITY/);
    assert.doesNotMatch(calls(), /^codesign /m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
