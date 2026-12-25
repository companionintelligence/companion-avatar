#!/usr/bin/env node
/**
 * check-16kb.mjs: fails when an Android build would not run on a device with 16 KB memory pages.
 * Google Play refuses updates whose native libraries are not ready from 2027-02-01
 * (https://developer.android.com/guide/practices/page-sizes).
 *
 *   node apps/mobile/scripts/check-16kb.mjs app-release.apk
 *   BUNDLETOOL=/path/to/bundletool.jar node apps/mobile/scripts/check-16kb.mjs app-release.aab
 *
 * Every 64-bit native library (lib/<abi>/ in an APK, <module>/lib/<abi>/ in an AAB) must align each
 * ELF PT_LOAD segment to at least 0x4000. An APK must also pass `zipalign -c -P 16 -v 4` (Android
 * build tools 35 or later; ZIPALIGN or ANDROID_HOME says where). An AAB with native libraries must
 * also report PAGE_ALIGNMENT_16K in `bundletool dump config`, which needs BUNDLETOOL.
 *
 * Needs `unzip`. Exit 0: ready. 1: not ready. 2: could not check.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PAGE = 0x4000n;
const BIG = { maxBuffer: 1024 * 1024 * 1024 };
const PT_LOAD = 1;

/** The 64-bit ABI of a native library's path in an APK or AAB, or null for anything else. */
export function nativeLibAbi(entry) {
  const match = /(?:^|\/)lib\/(arm64-v8a|x86_64)\/[^/]+\.so$/.exec(entry);
  return match ? match[1] : null;
}

/** The p_align of every PT_LOAD segment of an ELF file, as BigInts. Throws on anything else. */
export function loadAlignments(buffer) {
  if (buffer.length < 52 || buffer.toString('latin1', 0, 4) !== '\x7fELF') throw new Error('not an ELF file');
  const wide = buffer[4] === 2;
  if (!wide && buffer[4] !== 1) throw new Error(`unknown ELF class ${buffer[4]}`);
  const little = buffer[5] === 1;
  const u16 = (at) => (little ? buffer.readUInt16LE(at) : buffer.readUInt16BE(at));
  const u32 = (at) => (little ? buffer.readUInt32LE(at) : buffer.readUInt32BE(at));
  const u64 = (at) => (little ? buffer.readBigUInt64LE(at) : buffer.readBigUInt64BE(at));
  const phoff = wide ? Number(u64(0x20)) : u32(0x1c);
  const phentsize = u16(wide ? 0x36 : 0x2a);
  const phnum = u16(wide ? 0x38 : 0x2c);
  const alignments = [];
  for (let i = 0; i < phnum; i += 1) {
    const at = phoff + i * phentsize;
    if (u32(at) !== PT_LOAD) continue;
    alignments.push(wide ? u64(at + 48) : BigInt(u32(at + 28)));
  }
  return alignments;
}

/** The newest build-tools version that has the -P option of zipalign (35 or later), or null. */
export function pickBuildTools(versions) {
  const parsed = versions
    .map((name) => ({ name, parts: /^(\d+)\.(\d+)\.(\d+)$/.exec(name)?.slice(1).map(Number) }))
    .filter(({ parts }) => parts && parts[0] >= 35)
    .sort((a, b) => a.parts[0] - b.parts[0] || a.parts[1] - b.parts[1] || a.parts[2] - b.parts[2]);
  return parsed.length ? parsed[parsed.length - 1].name : null;
}

export function listEntries(archive) {
  return execFileSync('unzip', ['-Z1', archive], { ...BIG, encoding: 'utf8' }).split('\n').filter(Boolean);
}

/** One result per 64-bit native library in the archive. */
export function checkNativeLibs(archive, entries = listEntries(archive)) {
  return entries
    .filter((entry) => nativeLibAbi(entry))
    .map((entry) => {
      const alignments = loadAlignments(execFileSync('unzip', ['-p', archive, entry], BIG));
      return { entry, alignments, ok: alignments.length > 0 && alignments.every((a) => a >= PAGE) };
    });
}

/** True when `bundletool dump config` says the bundle's native libraries get 16 KB alignment. */
export function reportsPage16k(configDump) {
  return /"alignment"\s*:\s*"PAGE_ALIGNMENT_16K"/.test(configDump);
}

function findZipalign() {
  if (process.env.ZIPALIGN) return process.env.ZIPALIGN;
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Library/Android/sdk');
  const buildTools = path.join(sdk, 'build-tools');
  const version = existsSync(buildTools) ? pickBuildTools(readdirSync(buildTools)) : null;
  return version ? path.join(buildTools, version, process.platform === 'win32' ? 'zipalign.exe' : 'zipalign') : null;
}

function main(file) {
  if (!file || !/\.(apk|aab)$/.test(file) || !existsSync(file)) {
    console.error('usage: check-16kb.mjs <file.apk | file.aab>');
    return 2;
  }
  const entries = listEntries(file);
  const libs = checkNativeLibs(file, entries);
  for (const lib of libs) {
    console.log(`${lib.ok ? 'ok ' : 'BAD'} ${lib.entry}: PT_LOAD align ${lib.alignments.map((a) => `0x${a.toString(16)}`).join(' ')}`);
  }
  console.log(`${libs.length} 64-bit native libraries in ${path.basename(file)}`);
  let failed = libs.some((lib) => !lib.ok);

  if (file.endsWith('.apk')) {
    const zipalign = findZipalign();
    if (!zipalign || !existsSync(zipalign)) {
      console.error('check-16kb: zipalign from build tools 35 or later not found; set ZIPALIGN or ANDROID_HOME.');
      return 2;
    }
    try {
      execFileSync(zipalign, ['-c', '-P', '16', '-v', '4', file], { ...BIG, stdio: ['ignore', 'ignore', 'inherit'] });
      console.log(`ok  zipalign -c -P 16 -v 4 (${zipalign})`);
    } catch {
      console.log(`BAD zipalign -c -P 16 -v 4 (${zipalign})`);
      failed = true;
    }
  } else if (libs.length) {
    const bundletool = process.env.BUNDLETOOL;
    if (!bundletool) {
      console.error('check-16kb: this bundle has native libraries; set BUNDLETOOL to a bundletool jar to check its config.');
      return 2;
    }
    const dump = execFileSync('java', ['-jar', bundletool, 'dump', 'config', `--bundle=${file}`], { ...BIG, encoding: 'utf8' });
    const ok = reportsPage16k(dump);
    console.log(`${ok ? 'ok ' : 'BAD'} bundletool dump config: ${ok ? 'PAGE_ALIGNMENT_16K' : 'no PAGE_ALIGNMENT_16K'}`);
    failed = failed || !ok;
  }
  console.log(failed ? '16 KB pages: not ready.' : '16 KB pages: ready.');
  return failed ? 1 : 0;
}

// Compared by real path, so a run through a symlinked folder still runs (and still fails).
function runDirectly() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (runDirectly()) {
  try {
    process.exitCode = main(process.argv[2]);
  } catch (error) {
    console.error(`check-16kb: ${error.message}`);
    process.exitCode = 2;
  }
}
