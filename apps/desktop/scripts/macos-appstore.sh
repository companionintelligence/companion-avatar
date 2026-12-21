#!/usr/bin/env bash
# Build and sign the sandboxed Mac App Store .pkg. This does not upload to App Store Connect.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DESKTOP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
TAURI_DIR="$DESKTOP_DIR/src-tauri"
BASE_CONFIG="$TAURI_DIR/tauri.conf.json"
DEFAULT_PROFILE="$TAURI_DIR/MacAppStore.provisionprofile"
PROFILE_PATH="${MACOS_APPSTORE_PROFILE_PATH:-$DEFAULT_PROFILE}"
BUILD_NUMBER="${MACOS_APPSTORE_BUILD_NUMBER:-}"
OUTPUT_PKG="${MACOS_APPSTORE_OUTPUT:-}"
CHECK_ONLY=0
STORE_ONLY=0
PROFILE_EXPLICIT=0

die() {
  echo "macos-appstore: $1" >&2
  exit "${2:-1}"
}

usage() {
  cat <<'HELP'
Usage: scripts/macos-appstore.sh [--check] [--profile path | --store-only] [--output path]

Builds a universal, sandboxed Mac App Store .pkg and signs it for App Store Connect.
It never uploads. Set MACOS_APPSTORE_BUILD_NUMBER to a new numeric build version.
By default the profile is src-tauri/MacAppStore.provisionprofile (required for TestFlight).
Use --store-only for the Mac App Store only, without any profile or restricted entitlements.

Environment:
  MACOS_APPSTORE_PROFILE_PATH       Mac App Store Connect provisioning profile
  MACOS_APPSTORE_BUILD_NUMBER       unique CFBundleVersion for this upload (required)
  MACOS_APPSTORE_SIGNING_IDENTITY   override app signing identity
  MACOS_APPSTORE_INSTALLER_IDENTITY override installer signing identity
  MACOS_APPSTORE_OUTPUT             output .pkg path
HELP
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --check) CHECK_ONLY=1; shift ;;
    --store-only) STORE_ONLY=1; shift ;;
    --profile)
      [ "$#" -ge 2 ] || die "--profile requires a path" 2
      PROFILE_EXPLICIT=1
      PROFILE_PATH="$2"
      shift 2
      ;;
    --output)
      [ "$#" -ge 2 ] || die "--output requires a path" 2
      OUTPUT_PKG="$2"
      shift 2
      ;;
    --help|-h) usage; exit 0 ;;
    *) die "unknown option: $1 (use --help)" 2 ;;
  esac
done

[ "$(uname -s)" = "Darwin" ] || die "macOS only: the Mac App Store package requires Apple's signing tools." 2
for tool in security codesign productbuild pkgutil plutil lipo pnpm node; do
  command -v "$tool" >/dev/null 2>&1 || die "missing tool: $tool"
done
[ -x /usr/libexec/PlistBuddy ] || die "missing tool: /usr/libexec/PlistBuddy"
[ -f "$BASE_CONFIG" ] || die "Tauri config not found: $BASE_CONFIG"

if [ "$STORE_ONLY" -eq 1 ]; then
  [ "$PROFILE_EXPLICIT" -eq 0 ] && [ -z "${MACOS_APPSTORE_PROFILE_PATH:-}" ] ||
    die "--store-only conflicts with a profile. Remove one of the two options." 2
  PROFILE_PATH=""
elif [ ! -f "$PROFILE_PATH" ]; then
  echo "macos-appstore: missing Mac App Store Connect provisioning profile: $PROFILE_PATH" >&2
  echo "  Create a Mac App Store Connect profile for the final bundle ID and Mac App Distribution certificate." >&2
  [ -n "$BUILD_NUMBER" ] || echo "  missing: MACOS_APPSTORE_BUILD_NUMBER (choose a new numeric build version)." >&2
  exit 2
fi

case "$PROFILE_PATH" in
  ""|/*) ;;
  *) PROFILE_PATH="$(cd "$(dirname "$PROFILE_PATH")" && pwd)/$(basename "$PROFILE_PATH")" ;;
esac
if [ -n "$BUILD_NUMBER" ] && ! [[ "$BUILD_NUMBER" =~ ^[0-9]+([.][0-9]+){0,2}$ ]]; then
  die "MACOS_APPSTORE_BUILD_NUMBER must be one to three dot-separated numeric components." 2
fi
if [ -z "$BUILD_NUMBER" ]; then
  die "set MACOS_APPSTORE_BUILD_NUMBER to a new numeric CFBundleVersion before building." 2
fi

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/companion-avatar-appstore.XXXXXX")"
trap 'rm -rf "$WORK_DIR"' EXIT
CODE_IDENTITIES="$(security find-identity -v -p codesigning 2>/dev/null || true)"
ALL_IDENTITIES="$(security find-identity -v 2>/dev/null || true)"
identity_names() {
  printf '%s\n' "$1" | sed -nE 's/^[[:space:]]*[0-9]+\) [A-Fa-f0-9]+ "(.*)"$/\1/p'
}
# The Mac App Store joins the iOS and visionOS record. Direct downloads
# keep their original Tauri identifier and settings container.
BUNDLE_ID="com.companionintelligence.avatar"
# TN3125 permits profile-free App Store distribution for unrestricted entitlements.
# TestFlight still needs the profile. The signed sandbox, network and mic are checked in both modes.
if [ "$STORE_ONLY" -eq 1 ]; then
  APP_ID_PREFIX=""
  PROFILE_TEAM="$(identity_names "$CODE_IDENTITIES" |
    grep -E '^(Apple Distribution|Mac App Distribution|3rd Party Mac Developer Application):' |
    sed -nE 's/.*\(([A-Z0-9]{10})\)$/\1/p' | sort -u || true)"
  [[ "$PROFILE_TEAM" =~ ^[A-Z0-9]{10}$ ]] || die "store-only requires exactly one signing team. Use a team-specific profile."
else
  PROFILE_PLIST="$WORK_DIR/profile.plist"
  if ! security cms -D -i "$PROFILE_PATH" > "$PROFILE_PLIST"; then
    die "could not decode the provisioning profile. Use a Mac App Store Connect .provisionprofile file." 2
  fi

  plist_value() {
    /usr/libexec/PlistBuddy -c "Print :$1" "$PROFILE_PLIST" 2>/dev/null
  }
  PROFILE_TEAM="$(plist_value TeamIdentifier:0)" || die "profile has no TeamIdentifier."
  APP_ID_PREFIX="$(plist_value ApplicationIdentifierPrefix:0)" || die "profile has no application identifier prefix."
  PROFILE_APP_ID="$(plist_value Entitlements:com.apple.application-identifier)" || die "profile has no app identifier entitlement."
  PROFILE_GET_TASK_ALLOW="$(plist_value Entitlements:com.apple.security.get-task-allow || true)"

  [[ "$PROFILE_TEAM" =~ ^[A-Z0-9]{10}$ ]] || die "the profile TeamIdentifier is not a 10-character Apple team ID."
  [[ "$APP_ID_PREFIX" =~ ^[A-Z0-9]+$ ]] || die "the profile application identifier prefix is invalid."
  [ "$PROFILE_APP_ID" = "$APP_ID_PREFIX.$BUNDLE_ID" ] ||
    die "profile is for $PROFILE_APP_ID, but the shared Apple identifier is $BUNDLE_ID. Register the final bundle ID and create a matching profile."
  [ "$PROFILE_GET_TASK_ALLOW" != "true" ] || die "profile is a development profile; use a Mac App Store Connect distribution profile."
  PROFILE_DEVICE="$(plist_value ProvisionedDevices:0 || true)"
  PROFILE_ALL_DEVICES="$(plist_value ProvisionsAllDevices || true)"
  if [ -n "$PROFILE_DEVICE" ] || [ "$PROFILE_ALL_DEVICES" = "true" ]; then
    die "profile is for device or enterprise distribution, not the Mac App Store."
  fi
fi

APP_CANDIDATES="$(identity_names "$CODE_IDENTITIES" | grep -E "^(Apple Distribution|Mac App Distribution|3rd Party Mac Developer Application):.*\($PROFILE_TEAM\)$" || true)"
INSTALLER_CANDIDATES="$(identity_names "$ALL_IDENTITIES" | grep -E "^(Mac Installer Distribution|3rd Party Mac Developer Installer):.*\($PROFILE_TEAM\)$" || true)"

choose_identity() {
  local label="$1"
  local candidates="$2"
  local preferred_pattern="$3"
  local override="$4"
  local count preferred preferred_count
  if [ -n "$override" ]; then
    grep -Fxq -- "$override" <<< "$candidates" ||
      die "$label identity is not a valid identity for team $PROFILE_TEAM."
    printf '%s' "$override"
    return
  fi
  preferred="$(printf '%s\n' "$candidates" | grep -E "$preferred_pattern" || true)"
  preferred_count="$(printf '%s\n' "$preferred" | sed '/^$/d' | wc -l | tr -d ' ')"
  if [ "$preferred_count" -eq 1 ]; then
    printf '%s' "$preferred"
    return
  fi
  count="$(printf '%s\n' "$candidates" | sed '/^$/d' | wc -l | tr -d ' ')"
  if [ "$count" -eq 1 ]; then
    printf '%s' "$candidates"
    return
  fi
  if [ "$count" -eq 0 ]; then
    die "no valid $label identity for team $PROFILE_TEAM is in the keychain."
  fi
  die "multiple $label identities for team $PROFILE_TEAM; set the matching MACOS_APPSTORE_*_IDENTITY."
}

APP_SIGNING_IDENTITY="$(choose_identity "Mac App Distribution" "$APP_CANDIDATES" '^(Apple Distribution|Mac App Distribution):' "${MACOS_APPSTORE_SIGNING_IDENTITY:-}")"
INSTALLER_SIGNING_IDENTITY="$(choose_identity "Mac Installer Distribution" "$INSTALLER_CANDIDATES" '^Mac Installer Distribution:' "${MACOS_APPSTORE_INSTALLER_IDENTITY:-}")"

CHECKER="$DESKTOP_DIR/../mobile/scripts/check-release.mjs"
EXPECTED_VERSION="$(node "$CHECKER" --apple)"
[ "$BUILD_NUMBER" = "$(node "$CHECKER" --build)" ] || die "build number differs from release/candidate.json."
# Override the Store plist only. Cargo and direct packages still use the full semver.
plutil -convert xml1 -o "$WORK_DIR/Info.plist" "$TAURI_DIR/Info.plist"
plutil -insert CFBundleShortVersionString -string "$EXPECTED_VERSION" "$WORK_DIR/Info.plist"
TAURI_CONFIG="$WORK_DIR/tauri.appstore.conf.json"
GENERATED_ENTITLEMENTS="$WORK_DIR/Entitlements.appstore.plist"
node --input-type=module - "$TAURI_CONFIG" "$GENERATED_ENTITLEMENTS" "$PROFILE_PATH" "$APP_ID_PREFIX" "$PROFILE_TEAM" "$BUNDLE_ID" "$APP_SIGNING_IDENTITY" "$BUILD_NUMBER" <<'NODE'
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [configPath, entitlementsPath, profilePath, prefix, team, bundleId, identity, buildNumber] =
  process.argv.slice(2);
const xmlEscape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const appIdentifier = prefix + '.' + bundleId;
const entitlements = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
  '<plist version="1.0"><dict>',
  '<key>com.apple.security.app-sandbox</key><true/>',
  ...(profilePath ? [
    '<key>com.apple.application-identifier</key><string>' + xmlEscape(appIdentifier) + '</string>',
    '<key>com.apple.developer.team-identifier</key><string>' + xmlEscape(team) + '</string>'
  ] : []),
  '<key>com.apple.security.network.client</key><true/>',
  '<key>com.apple.security.device.audio-input</key><true/>',
  '</dict></plist>'
].join('\n') + '\n';
writeFileSync(entitlementsPath, entitlements);
const config = {
  identifier: bundleId,
  build: { beforeBuildCommand: "", frontendDist: resolve(configPath, "../payload") },
  bundle: {
    targets: ['app'],
    macOS: {
      signingIdentity: identity,
      entitlements: resolve(entitlementsPath),
      ...(profilePath ? { files: { 'embedded.provisionprofile': resolve(profilePath) } } : {}),
      infoPlist: resolve(configPath, "../Info.plist"),
      bundleVersion: buildNumber
    }
  }
};
writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
NODE

plutil -lint "$GENERATED_ENTITLEMENTS" >/dev/null
if [ "$STORE_ONLY" -eq 1 ]; then
  echo "macos-appstore: sandbox, network and microphone only."
fi
if [ "$CHECK_ONLY" -eq 1 ]; then
  echo "macos-appstore: preflight OK for $BUNDLE_ID. Matching app and installer identities are present."
  if [ "$STORE_ONLY" -eq 1 ]; then
    echo "  Mac App Store only. No TestFlight support without a profile."
  else
    echo "  profile: $PROFILE_PATH"
  fi
  echo "  build number: $BUILD_NUMBER"
  echo "  nothing was built, signed, or uploaded."
  exit 0
fi

if [ -z "$OUTPUT_PKG" ]; then
  OUTPUT_PKG="$TAURI_DIR/target/appstore/Companion-Avatar-$BUILD_NUMBER.pkg"
fi
case "$OUTPUT_PKG" in
  /*) ;;
  *) OUTPUT_PKG="$DESKTOP_DIR/$OUTPUT_PKG" ;;
esac
mkdir -p "$(dirname "$OUTPUT_PKG")"

echo "Building universal Mac App Store app..."
(
  cd "$DESKTOP_DIR"
  VITE_XR_PACKAGE=desktop pnpm --filter @ci-avatar/web build
  AVATAR_NOTICES_STRICT=1 pnpm run notices
  # Both architectures must embed the exact same files, even during another web build.
  cp -R "$DESKTOP_DIR/../web/dist" "$WORK_DIR/payload"
  node --input-type=module - "$WORK_DIR/payload" <<'NODE'
import { verify } from './scripts/store-payload.mjs'
console.log('June desktop payload', verify(process.argv[2], 'src-tauri/notices', process.env.VITE_XR_SENTRY_DSN))
NODE
  pnpm exec tauri build --bundles app --target universal-apple-darwin --config "$TAURI_CONFIG"
)
APP="$TAURI_DIR/target/universal-apple-darwin/release/bundle/macos/Companion Avatar.app"
[ -d "$APP" ] || die "Tauri build succeeded but app bundle was not found at $APP."

APP_INFO="$APP/Contents/Info.plist"
APP_BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP_INFO")"
APP_MARKETING_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP_INFO")"
[ "$APP_MARKETING_VERSION" = "$EXPECTED_VERSION" ] || die "unexpected app marketing version."
APP_BUNDLE_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$APP_INFO")"
APP_ENCRYPTION_DECLARATION="$(/usr/libexec/PlistBuddy -c 'Print :ITSAppUsesNonExemptEncryption' "$APP_INFO" 2>/dev/null || true)"
APP_MICROPHONE_DESCRIPTION="$(/usr/libexec/PlistBuddy -c 'Print :NSMicrophoneUsageDescription' "$APP_INFO" 2>/dev/null || true)"
[ "$APP_BUNDLE_ID" = "$BUNDLE_ID" ] || die "built app has bundle ID $APP_BUNDLE_ID; expected $BUNDLE_ID."
[ "$APP_BUNDLE_VERSION" = "$BUILD_NUMBER" ] || die "built app has build number $APP_BUNDLE_VERSION; expected $BUILD_NUMBER."
[ "$APP_ENCRYPTION_DECLARATION" = "false" ] || die "Info.plist must declare ITSAppUsesNonExemptEncryption=false after confirming the export classification."
[ -n "$APP_MICROPHONE_DESCRIPTION" ] || die "Info.plist must include NSMicrophoneUsageDescription."

EXECUTABLE_NAME="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP_INFO")"
EXECUTABLE="$APP/Contents/MacOS/$EXECUTABLE_NAME"
ARCHS="$(lipo -archs "$EXECUTABLE")"
if [[ " $ARCHS " != *" arm64 "* || " $ARCHS " != *" x86_64 "* ]]; then
  die "app is not universal (found architectures: $ARCHS)."
fi

bash "$SCRIPT_DIR/macos-bundle-permissions.sh" "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"
SIGNATURE_INFO="$(codesign -dv --verbose=4 "$APP" 2>&1)"
case "$SIGNATURE_INFO" in
  *"TeamIdentifier=$PROFILE_TEAM"*) ;;
  *) die "the app signature does not identify team $PROFILE_TEAM." ;;
esac
SIGNED_ENTITLEMENTS="$WORK_DIR/signed-entitlements.plist"
codesign -d --entitlements :- "$APP" > "$SIGNED_ENTITLEMENTS" 2>/dev/null ||
  die "could not read the app's signed entitlements."
SIGNED_SANDBOX="$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.app-sandbox' "$SIGNED_ENTITLEMENTS" 2>/dev/null || true)"
SIGNED_APP_ID="$(/usr/libexec/PlistBuddy -c 'Print :com.apple.application-identifier' "$SIGNED_ENTITLEMENTS" 2>/dev/null || true)"
SIGNED_TEAM_ID="$(/usr/libexec/PlistBuddy -c 'Print :com.apple.developer.team-identifier' "$SIGNED_ENTITLEMENTS" 2>/dev/null || true)"
SIGNED_NETWORK_CLIENT="$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.network.client' "$SIGNED_ENTITLEMENTS" 2>/dev/null || true)"
SIGNED_AUDIO_INPUT="$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.device.audio-input' "$SIGNED_ENTITLEMENTS" 2>/dev/null || true)"
[ "$SIGNED_SANDBOX" = "true" ] || die "the signed app does not carry App Sandbox."
[ "$SIGNED_NETWORK_CLIENT" = "true" ] || die "the signed app does not have its required outbound network entitlement."
[ "$SIGNED_AUDIO_INPUT" = "true" ] || die "the signed app does not have its required microphone entitlement."

if [ "$STORE_ONLY" -eq 1 ]; then
  [ ! -e "$APP/Contents/embedded.provisionprofile" ] || die "unexpected profile in store-only build."
  plutil -convert json -o - "$SIGNED_ENTITLEMENTS" | node -e '
    const entitlements = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    const allowed = ["com.apple.security.app-sandbox", "com.apple.security.network.client", "com.apple.security.device.audio-input"];
    if (Object.keys(entitlements).some(key => !allowed.includes(key))) throw Error("Unexpected signed entitlement. Use a matching provisioning profile.");
  '
else
  [ "$SIGNED_APP_ID" = "$APP_ID_PREFIX.$BUNDLE_ID" ] || die "the signed app identifier entitlement does not match the profile."
  [ "$SIGNED_TEAM_ID" = "$PROFILE_TEAM" ] || die "the signed team entitlement does not match the profile."
  EMBEDDED_PROFILE="$APP/Contents/embedded.provisionprofile"
  [ -f "$EMBEDDED_PROFILE" ] || die "the app bundle is missing Contents/embedded.provisionprofile."
  security cms -D -i "$EMBEDDED_PROFILE" > "$WORK_DIR/embedded-profile.plist" ||
    die "the embedded provisioning profile could not be decoded."
  EMBEDDED_APP_ID="$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:com.apple.application-identifier' "$WORK_DIR/embedded-profile.plist" 2>/dev/null || true)"
  EMBEDDED_TEAM_ID="$(/usr/libexec/PlistBuddy -c 'Print :TeamIdentifier:0' "$WORK_DIR/embedded-profile.plist" 2>/dev/null || true)"
  [ "$EMBEDDED_APP_ID" = "$APP_ID_PREFIX.$BUNDLE_ID" ] || die "the embedded profile does not match the app."
  [ "$EMBEDDED_TEAM_ID" = "$PROFILE_TEAM" ] || die "the embedded profile team does not match the signed app."

fi

echo "Packaging Mac App Store installer..."
productbuild --sign "$INSTALLER_SIGNING_IDENTITY" --component "$APP" /Applications "$OUTPUT_PKG"
pkgutil --check-signature "$OUTPUT_PKG"
echo "macos-appstore: signed package ready: $OUTPUT_PKG"
echo "Upload it with Transporter or App Store Connect after completing the Mac listing and compliance fields."
