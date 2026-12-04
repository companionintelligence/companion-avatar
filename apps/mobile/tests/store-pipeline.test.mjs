// What the store builds (.github/workflows/mobile-release.yml) rely on in the Android and iOS projects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file) => readFile(path.join(here, file), 'utf8');

test('a store build can set the Android versionCode without editing the project', async () => {
  const gradle = await read('../android/app/build.gradle');
  assert.match(gradle, /System\.getenv\('AVATAR_VERSION_CODE'\)/);
  assert.match(gradle, /versionCode storeVersionCode\.toInteger\(\)/);
});

test('the Android release script checks the APK and the bundle for 16 KB pages', async () => {
  const script = await read('../scripts/android-release.sh');
  assert.match(script, /check-16kb\.mjs" "\$APK"/);
  assert.match(script, /check-16kb\.mjs" "\$AAB"/);
  assert.doesNotMatch(script, /build-tools\/\d/);
});

test('the Android app targets API 36, which Google Play requires', async () => {
  const variables = await read('../android/variables.gradle');
  assert.ok(Number(variables.match(/targetSdkVersion = (\d+)/)?.[1]) >= 36);
});
