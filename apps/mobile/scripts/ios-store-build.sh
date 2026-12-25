#!/usr/bin/env bash
# ios-store-build.sh: the App Store build of the iOS shell, for .github/workflows/mobile-release.yml
# and by hand. ios-archive.sh stays as the local archive with Xcode's automatic signing.
#
#   IOS_BUILD_NUMBER=<n> [IOS_VERSION=<x.y.z>] apps/mobile/scripts/ios-store-build.sh unsigned
#   IOS_BUILD_NUMBER=<n> APPLE_TEAM_ID=<id> IOS_PROFILE_NAME=<profile> ... ios-store-build.sh signed
#   ... plus APPSTORE_API_KEY_ID APPSTORE_API_ISSUER_ID APPSTORE_API_KEY_PATH ... ios-store-build.sh upload
#
# unsigned  a Release archive with signing off, zipped. It cannot be installed or uploaded.
# signed    a Release archive and App Store IPA, signed manually with the distribution certificate in
#           the keychain and the named App Store profile (installed beforehand). Nothing is uploaded.
# upload    signed, then the same archive is sent to App Store Connect (TestFlight) by xcodebuild
#           with the API key, never altool. Nothing is submitted for review.
#
# IOS_BUILD_NUMBER is CFBundleVersion and must be new for each upload. IOS_VERSION replaces the
# project's MARKETING_VERSION. Run `pnpm sync:ios` in apps/mobile first (cap sync and the third-party
# notices): this script does not build the web app, and an app without the notices is refused. Output
# lands in ios/DerivedData/store/, which is gitignored and emptied on each run. The project file is
# changed only while a signed build runs, and restored when the script ends.
set -euo pipefail

die() { echo "ios-store-build: $*" >&2; exit 2; }
warn() {
  if [[ -n "${GITHUB_ACTIONS:-}" ]]; then echo "::warning::$*"; else echo "ios-store-build: warning: $*"; fi
}

MODE="${1:-}"
case "$MODE" in
  unsigned | signed | upload) ;;
  *) die "usage: ios-store-build.sh unsigned|signed|upload" ;;
esac
[[ $# -eq 1 ]] || die "usage: ios-store-build.sh unsigned|signed|upload"

BUNDLE_ID="com.companionintelligence.avatar"
MOBILE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_ROOT="$(cd "$MOBILE_DIR/../.." && pwd)"
IOS_DIR="$MOBILE_DIR/ios"
PROJECT="$IOS_DIR/App/App.xcodeproj"
PBXPROJ="$PROJECT/project.pbxproj"
WORK="$IOS_DIR/DerivedData/store"
ARCHIVE="$WORK/App.xcarchive"
SIGNING="$REPO_ROOT/scripts/xcode-manual-signing.mjs"

[[ "${IOS_BUILD_NUMBER:-}" =~ ^[1-9][0-9]{0,8}$ ]] || die "IOS_BUILD_NUMBER must be a whole number above 0"
if [[ -n "${IOS_VERSION:-}" ]]; then
  [[ "$IOS_VERSION" =~ ^[0-9]+(\.[0-9]+){0,2}$ ]] || die "IOS_VERSION must look like 1.1 or 1.1.0"
fi
if [[ "$MODE" != unsigned ]]; then
  [[ "${APPLE_TEAM_ID:-}" =~ ^[A-Z0-9]{10}$ ]] || die "APPLE_TEAM_ID (the 10-character team ID) is needed to sign"
  [[ -n "${IOS_PROFILE_NAME:-}" ]] || die "IOS_PROFILE_NAME (the installed App Store profile) is needed to sign"
fi
if [[ "$MODE" == upload ]]; then
  [[ -n "${APPSTORE_API_KEY_ID:-}" && -n "${APPSTORE_API_ISSUER_ID:-}" ]] || die "APPSTORE_API_KEY_ID and APPSTORE_API_ISSUER_ID are needed to upload"
  [[ -f "${APPSTORE_API_KEY_PATH:-}" ]] || die "APPSTORE_API_KEY_PATH must name the App Store Connect key file"
fi
command -v xcodebuild >/dev/null 2>&1 || die "xcodebuild not found"
command -v node >/dev/null 2>&1 || die "node not found"
[[ -f "$IOS_DIR/App/App/public/index.html" ]] || die "web bundle missing: run 'pnpm sync:ios' in apps/mobile first"
[[ -f "$IOS_DIR/App/App/public/licenses/THIRD-PARTY-NOTICES.txt" ]] || die "third-party notices missing: run 'pnpm sync:ios' in apps/mobile first"

XCODE_VERSION="$(xcodebuild -version | awk 'NR==1 {print $2}')"
XCODE_MAJOR="${XCODE_VERSION%%.*}"
[[ "$XCODE_MAJOR" =~ ^[0-9]+$ ]] || die "could not read the Xcode version"
(( XCODE_MAJOR >= 26 )) || die "App Store uploads need Xcode 26 or later; this is Xcode $XCODE_VERSION"
echo "ios-store-build: $MODE build with Xcode $XCODE_VERSION"
(( XCODE_MAJOR >= 27 )) || warn "From April 2027 App Store uploads need the iOS 27 SDK (Xcode 27)."

rm -rf "$WORK"
mkdir -p "$WORK"

if [[ "$MODE" != unsigned ]]; then
  BACKUP="$WORK/project.pbxproj.orig"
  cp "$PBXPROJ" "$BACKUP"
  trap 'cp "$BACKUP" "$PBXPROJ"' EXIT
  SIGNING_TEAM="$APPLE_TEAM_ID" SIGNING_PROFILE="$IOS_PROFILE_NAME" node "$SIGNING" "$PBXPROJ" App
fi

settings=("CURRENT_PROJECT_VERSION=$IOS_BUILD_NUMBER" ENABLE_USER_SCRIPT_SANDBOXING=NO)
[[ -z "${IOS_VERSION:-}" ]] || settings+=("MARKETING_VERSION=$IOS_VERSION")
[[ "$MODE" != unsigned ]] || settings+=(CODE_SIGNING_ALLOWED=NO)

xcodebuild \
  -project "$PROJECT" \
  -scheme App \
  -configuration Release \
  -sdk iphoneos \
  -destination "generic/platform=iOS" \
  -derivedDataPath "$WORK/dd" \
  -archivePath "$ARCHIVE" \
  "${settings[@]}" \
  archive

# The product must be this app, at the asked version, with what App Store rules ask of it.
check_app() {
  local app="$1" plist="$1/Info.plist" id version build
  [[ -f "$plist" ]] || die "no app at $app"
  id="$(plutil -extract CFBundleIdentifier raw -o - "$plist")"
  version="$(plutil -extract CFBundleShortVersionString raw -o - "$plist")"
  build="$(plutil -extract CFBundleVersion raw -o - "$plist")"
  [[ "$id" == "$BUNDLE_ID" ]] || die "the bundle id is $id"
  [[ "$build" == "$IOS_BUILD_NUMBER" ]] || die "the build number is $build, not $IOS_BUILD_NUMBER"
  [[ -z "${IOS_VERSION:-}" || "$version" == "$IOS_VERSION" ]] || die "the version is $version, not $IOS_VERSION"
  [[ -f "$app/PrivacyInfo.xcprivacy" ]] || die "the app has no privacy manifest"
  plutil -extract UILaunchStoryboardName raw -o - "$plist" >/dev/null || die "no launch screen key"
  plutil -extract UIApplicationSceneManifest xml1 -o /dev/null "$plist" || die "no UIScene manifest"
  [[ -f "$app/public/index.html" ]] || die "the web bundle is missing from the app"
  [[ -f "$app/public/licenses/THIRD-PARTY-NOTICES.txt" ]] || die "the app carries no third-party notices"
  APP_VERSION="$version"
  echo "ios-store-build: $id $version ($build), SDK $(plutil -extract DTSDKName raw -o - "$plist"), minimum iOS $(plutil -extract MinimumOSVersion raw -o - "$plist")"
}
check_app "$ARCHIVE/Products/Applications/App.app"

if [[ "$MODE" == unsigned ]]; then
  ZIP="$WORK/avatar-companion-ios-$APP_VERSION-$IOS_BUILD_NUMBER-unsigned.xcarchive.zip"
  ditto -c -k --keepParent "$ARCHIVE" "$ZIP"
  echo "ios-store-build: unsigned archive (not installable, not uploadable): $ZIP"
  exit 0
fi

export_archive() {
  local destination="$1"
  shift
  SIGNING_TEAM="$APPLE_TEAM_ID" SIGNING_PROFILE="$IOS_PROFILE_NAME" \
    node "$SIGNING" --export-options "$WORK/ExportOptions-$destination.plist" "$BUNDLE_ID" "$destination"
  xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportPath "$WORK/$destination" \
    -exportOptionsPlist "$WORK/ExportOptions-$destination.plist" "$@"
}

export_archive export
exported=("$WORK"/export/*.ipa)
[[ -f "${exported[0]}" ]] || die "the export produced no IPA"
IPA="$WORK/avatar-companion-ios-$APP_VERSION-$IOS_BUILD_NUMBER.ipa"
cp "${exported[0]}" "$IPA"
python3 -B "$MOBILE_DIR/scripts/check_payload.py" "$REPO_ROOT/apps/web/dist" "$IPA"

mkdir -p "$WORK/ipa"
unzip -q "$IPA" -d "$WORK/ipa"
signed_app=("$WORK"/ipa/Payload/*.app)
check_app "${signed_app[0]}"
codesign --verify --deep --strict "${signed_app[0]}"
[[ -f "${signed_app[0]}/embedded.mobileprovision" ]] || die "no provisioning profile in the IPA"
codesign -d --extract-certificates="$WORK/cert" "${signed_app[0]}"
node "$REPO_ROOT/scripts/apple-signing-issuer.mjs" "$WORK/cert0"
rm -rf "$WORK/ipa" "$WORK"/cert[0-9]*
echo "ios-store-build: signed IPA: $IPA"

if [[ "$MODE" == upload ]]; then
  export_archive upload -allowProvisioningUpdates \
    -authenticationKeyPath "$APPSTORE_API_KEY_PATH" \
    -authenticationKeyID "$APPSTORE_API_KEY_ID" \
    -authenticationKeyIssuerID "$APPSTORE_API_ISSUER_ID"
  echo "ios-store-build: sent to App Store Connect. It shows in TestFlight after processing; nothing is submitted for review."
fi
