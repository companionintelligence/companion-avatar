// The 16 KB page check mobile builds run (scripts/check-16kb.mjs), against hand-made ELF files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNativeLibs, loadAlignments, nativeLibAbi, pickBuildTools, reportsPage16k } from '../scripts/check-16kb.mjs';

const script = fileURLToPath(new URL('../scripts/check-16kb.mjs', import.meta.url));

/** A little-endian ELF64 header with one PT_PHDR and PT_LOAD segments of the given alignments. */
function elf64(...alignments) {
  const phnum = alignments.length + 1;
  const buffer = Buffer.alloc(64 + 56 * phnum);
  buffer.write('\x7fELF', 0, 'latin1');
  buffer[4] = 2; // ELFCLASS64
  buffer[5] = 1; // little endian
  buffer.writeBigUInt64LE(64n, 0x20); // e_phoff
  buffer.writeUInt16LE(56, 0x36); // e_phentsize
  buffer.writeUInt16LE(phnum, 0x38); // e_phnum
  buffer.writeUInt32LE(6, 64); // PT_PHDR, whose alignment does not count
  buffer.writeBigUInt64LE(8n, 64 + 48);
  alignments.forEach((align, i) => {
    const at = 64 + 56 * (i + 1);
    buffer.writeUInt32LE(1, at); // PT_LOAD
    buffer.writeBigUInt64LE(BigInt(align), at + 48);
  });
  return buffer;
}

function zipOf(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-16kb-'));
  for (const [name, data] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), data);
  }
  execFileSync('zip', ['-q', '-r', 'test.zip', ...Object.keys(files)], { cwd: dir });
  return { dir, zip: path.join(dir, 'test.zip') };
}

test('reads the PT_LOAD alignments of an ELF file and nothing else', () => {
  assert.deepEqual(loadAlignments(elf64(0x4000, 0x10000)), [0x4000n, 0x10000n]);
  assert.throws(() => loadAlignments(Buffer.alloc(64)), /not an ELF/);
});

test('looks at 64-bit libraries in APK and AAB layouts only', () => {
  assert.equal(nativeLibAbi('lib/arm64-v8a/libfoo.so'), 'arm64-v8a');
  assert.equal(nativeLibAbi('base/lib/x86_64/libfoo.so'), 'x86_64');
  assert.equal(nativeLibAbi('lib/armeabi-v7a/libfoo.so'), null);
  assert.equal(nativeLibAbi('assets/public/lib.so'), null);
});

test('takes the newest build tools with zipalign -P, 35 or later', () => {
  assert.equal(pickBuildTools(['34.0.0', '35.0.0', '36.1.0', '36.0.0', '37.0.0-rc1']), '36.1.0');
  assert.equal(pickBuildTools(['33.0.2', '34.0.0']), null);
});

test('reads PAGE_ALIGNMENT_16K from a bundletool config dump', () => {
  assert.ok(reportsPage16k('{ "optimizations": { "uncompressNativeLibraries": { "enabled": true, "alignment": "PAGE_ALIGNMENT_16K" } } }'));
  assert.ok(!reportsPage16k('{ "optimizations": { "uncompressNativeLibraries": { "enabled": true, "alignment": "PAGE_ALIGNMENT_4K" } } }'));
});

test('flags a 64-bit library aligned to less than 16 KB', () => {
  const { dir, zip } = zipOf({
    'lib/arm64-v8a/libgood.so': elf64(0x4000, 0x4000),
    'lib/x86_64/libbad.so': elf64(0x4000, 0x1000),
    'lib/armeabi-v7a/libold.so': elf64(0x1000),
    'classes.dex': Buffer.from('dex')
  });
  try {
    const results = checkNativeLibs(zip);
    assert.deepEqual(
      results.map((r) => [r.entry, r.ok]).sort(),
      [['lib/arm64-v8a/libgood.so', true], ['lib/x86_64/libbad.so', false]]
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('passes an AAB without native libraries without needing bundletool, and fails closed with them', () => {
  const bare = zipOf({ 'base/dex/classes.dex': Buffer.from('dex') });
  const libs = zipOf({ 'base/lib/arm64-v8a/libfoo.so': elf64(0x4000) });
  try {
    const aab = (zip) => {
      const file = zip.replace(/\.zip$/, '.aab');
      execFileSync('cp', [zip, file]);
      const env = { ...process.env };
      delete env.BUNDLETOOL;
      return spawnSync(process.execPath, [script, file], { encoding: 'utf8', env });
    };
    assert.equal(aab(bare.zip).status, 0);
    const result = aab(libs.zip);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /set BUNDLETOOL/);
  } finally {
    rmSync(bare.dir, { recursive: true, force: true });
    rmSync(libs.dir, { recursive: true, force: true });
  }
});

test('still checks when run through a symlinked folder', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-16kb-link-'));
  try {
    symlinkSync(path.dirname(script), path.join(dir, 'scripts'));
    const result = spawnSync(process.execPath, [path.join(dir, 'scripts/check-16kb.mjs')], { encoding: 'utf8' });
    assert.equal(result.status, 2, 'a run that does nothing would pass every build');
    assert.match(result.stderr, /usage/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
