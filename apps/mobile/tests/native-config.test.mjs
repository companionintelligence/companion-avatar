import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = await readFile(path.join(here, '../capacitor.config.ts'), 'utf8');
const gradle = await readFile(path.join(here, '../android/app/build.gradle'), 'utf8');
const pkg = JSON.parse(await readFile(path.join(here, '../package.json'), 'utf8'));
const manifest = await readFile(path.join(here, '../android/app/src/main/AndroidManifest.xml'), 'utf8');
const infoPlist = await readFile(path.join(here, '../ios/App/App/Info.plist'), 'utf8');
const strings = await readFile(path.join(here, '../android/app/src/main/res/values/strings.xml'), 'utf8');

test('the phone apps are named Companion Avatar on the home screen and in their permission prompts', () => {
  assert.match(infoPlist, /<key>CFBundleDisplayName<\/key>\s*<string>Companion Avatar<\/string>/);
  for (const name of ['app_name', 'title_activity_main']) {
    assert.match(strings, new RegExp(`<string name="${name}">Companion Avatar</string>`));
  }
  const reasons = [...infoPlist.matchAll(/<key>NS\w+UsageDescription<\/key>\s*<string>([^<]*)<\/string>/g)];
  assert.equal(reasons.length, 3);
  for (const [, reason] of reasons) assert.match(reason, /^Companion Avatar /);
});

test('iOS says why it uses the microphone and speech recognition', () => {
  // WKWebView refuses speech input without both, and App Review rejects an empty reason.
  for (const key of ['NSMicrophoneUsageDescription', 'NSSpeechRecognitionUsageDescription']) {
    const reason = infoPlist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))?.[1];
    assert.ok(reason && reason.trim().length > 0, `Info.plist has no ${key}`);
  }
});

test('iOS says why it reaches a server on the local network', () => {
  // A person's own server is often on their network. iOS asks before the app reaches it, with this reason.
  const reason = infoPlist.match(/<key>NSLocalNetworkUsageDescription<\/key>\s*<string>([^<]*)<\/string>/)?.[1];
  assert.ok(reason && reason.trim().length > 0, 'Info.plist has no NSLocalNetworkUsageDescription');
});

test('the iOS launch screen shows the app mark on the app background colour', async () => {
  const ios = path.join(here, '../ios/App/App');
  const storyboard = await readFile(path.join(ios, 'Base.lproj/LaunchScreen.storyboard'), 'utf8');
  const html = await readFile(path.join(here, '../../web/index.html'), 'utf8');
  const theme = html.match(/<meta name="theme-color" content="(#[0-9a-f]{6})"/i)?.[1];

  // Launch screen, web view and page share one colour, so a cold start does not flash.
  const rgb = storyboard.match(/key="backgroundColor" red="([\d.]+)" green="([\d.]+)" blue="([\d.]+)"/);
  const hex = (value) => Math.round(Number(value) * 255).toString(16).padStart(2, '0');
  assert.equal(`#${rgb.slice(1).map(hex).join('')}`, theme);
  assert.equal(config.match(/ios:\s*\{[^}]*backgroundColor:\s*'(#[0-9a-f]{6})'/is)?.[1], theme);

  assert.match(storyboard, /image="LaunchMark"/);
  const set = path.join(ios, 'Assets.xcassets/LaunchMark.imageset');
  const { images } = JSON.parse(await readFile(path.join(set, 'Contents.json'), 'utf8'));
  assert.equal(images.length, 3);
  for (const { filename } of images) await access(path.join(set, filename));
});

test('the Android launch theme, web view and page share one colour', async () => {
  const html = await readFile(path.join(here, '../../web/index.html'), 'utf8');
  const theme = html.match(/<meta name="theme-color" content="(#[0-9a-f]{6})"/i)?.[1];
  const colors = await readFile(path.join(here, '../android/app/src/main/res/values/colors.xml'), 'utf8');
  assert.equal(colors.match(/<color name="ci_navy">(#[0-9a-f]{6})<\/color>/i)?.[1], theme);
  // A web view is white until its page paints, unless the config names a colour.
  assert.equal(config.match(/android:\s*\{[^}]*backgroundColor:\s*'(#[0-9a-f]{6})'/is)?.[1], theme);
});

test('Companion Avatar mobile config embeds the app and does not load the hosted site', () => {
  assert.match(config, /appId:\s*'com\.companionintelligence\.avatar'/);
  assert.match(config, /appName:\s*'Companion Avatar'/);
  assert.match(config, /webDir:\s*'\.\.\/web\/dist'/);
  assert.doesNotMatch(config, /server:\s*\{[^}]*url:/s);
});

test('the device test is built outside the folder that a sync copies into the apps', async () => {
  const bench = await readFile(path.join(here, '../../web/vite.bench.config.ts'), 'utf8');
  const outDir = bench.match(/outDir:\s*'([^']+)'/)?.[1];
  assert.ok(outDir && !/^dist(\/|$)/.test(outDir), `vite.bench.config.ts writes ${outDir}`);
});

test('Android versionName is the app version and versionCode is a whole number', () => {
  // Android installs an update only over a lower versionCode; the release workflow checks the tag
  // against versionName.
  assert.equal(gradle.match(/versionName\s+"([^"]+)"/)?.[1], pkg.version);
  assert.match(gradle, /versionCode\s+[1-9]\d*\s*\n/);
});

test('Android does not back up the app data to Google', () => {
  // The WebView's storage holds the chat settings and the endpoint the user picked.
  const application = manifest.match(/<application\b[^>]*>/s)?.[0] ?? '';
  assert.match(application, /android:allowBackup="false"/);
});

test('the Android app carries the third-party notices', () => {
  // Written into android/app/src/main/assets/licenses, which Gradle packs into the APK's assets.
  assert.match(pkg.scripts.notices, /third-party-notices\.mjs --parts web,assets,android --gradle android --out android\/app\/src\/main\/assets\/licenses$/);
});

test('Android release signing comes from the environment and applies only when complete', () => {
  for (const name of ['KEYSTORE_PATH', 'KEYSTORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD']) {
    assert.ok(gradle.includes(`, '${name}')`), `build.gradle does not read ${name}`);
  }
  assert.match(gradle, /def releaseSigning = releaseStoreFile && releaseStorePassword && releaseKeyAlias && releaseKeyPassword/);
  assert.match(gradle, /if \(releaseSigning\) \{\s*signingConfig signingConfigs\.release/);
  assert.doesNotMatch(gradle, /debuggable\s+true/);
});

test('the iOS privacy manifest declares what the Companion account sign-in collects', async () => {
  // The CI Portal keeps the device's sign-in on the person's account and sends the app their name
  // and email, so the store's App Privacy answers and this manifest list all three, linked.
  const privacy = await readFile(path.join(here, '../ios/App/App/PrivacyInfo.xcprivacy'), 'utf8');
  assert.match(privacy, /<key>NSPrivacyTracking<\/key>\s*<false\/>/);
  for (const type of ['Name', 'EmailAddress', 'UserID']) {
    const entry = new RegExp(
      `<string>NSPrivacyCollectedDataType${type}</string>\\s*` +
        '<key>NSPrivacyCollectedDataTypeLinked</key>\\s*<true/>\\s*' +
        '<key>NSPrivacyCollectedDataTypeTracking</key>\\s*<false/>'
    );
    assert.match(privacy, entry, `PrivacyInfo.xcprivacy does not declare ${type} as linked and not tracking`);
  }
});
