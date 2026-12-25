#!/usr/bin/env bash
# apple-ci-signing.sh: sets up Apple signing on a CI runner, and removes it again. Used by the
# macOS signing job of native-release.yml and by mobile-release.yml. It changes the runner's keychain
# list, so it runs only where RUNNER_TEMP is set.
#
#   apple-ci-signing.sh keychain
#       imports APPLE_CERTIFICATE (a base64 .p12, password APPLE_CERTIFICATE_PASSWORD) into a new
#       keychain, masks the names of its signing identities in the log (they can name a person),
#       and writes the first one to $GITHUB_ENV as APPLE_IDENTITY_NAME.
#   apple-ci-signing.sh profile <bundle id>
#       installs APPLE_PROVISIONING_PROFILE_BASE64 after checking that it is an App Store profile of
#       team APPLE_TEAM_ID for that bundle id, and writes its name to $GITHUB_ENV as APPLE_PROFILE_NAME.
#   apple-ci-signing.sh cleanup
#       deletes the keychain, the installed profiles and every decoded file.
set -euo pipefail

die() { echo "apple-ci-signing: $*" >&2; exit 2; }

[[ -n "${RUNNER_TEMP:-}" ]] || die "RUNNER_TEMP is not set: this script is for CI runners"
DIR="$RUNNER_TEMP/apple-signing"
KEYCHAIN="$DIR/signing.keychain-db"
INSTALLED="$DIR/installed-profiles"

decode() { printf '%s' "$1" | tr -d ' \r\n' | base64 --decode; }
private_dir() { mkdir -p "$DIR"; chmod 700 "$DIR"; }

case "${1:-}" in
  keychain)
    [[ -n "${APPLE_CERTIFICATE:-}" && -n "${APPLE_CERTIFICATE_PASSWORD:-}" ]] ||
      die "APPLE_CERTIFICATE and APPLE_CERTIFICATE_PASSWORD are needed"
    private_dir
    password="$(openssl rand -hex 24)"
    echo "::add-mask::$password"
    decode "$APPLE_CERTIFICATE" > "$DIR/certificate.p12"
    security create-keychain -p "$password" "$KEYCHAIN"
    security set-keychain-settings -lut 21600 "$KEYCHAIN"
    security unlock-keychain -p "$password" "$KEYCHAIN"
    security import "$DIR/certificate.p12" -P "$APPLE_CERTIFICATE_PASSWORD" -A -t cert -f pkcs12 -k "$KEYCHAIN"
    rm -f "$DIR/certificate.p12"
    security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$KEYCHAIN" > /dev/null
    existing=()
    while IFS= read -r line; do
      line="${line#*\"}"
      existing+=("${line%\"*}")
    done < <(security list-keychains -d user)
    security list-keychains -d user -s "$KEYCHAIN" ${existing[@]+"${existing[@]}"}
    security find-identity -v -p codesigning "$KEYCHAIN" | sed -n 's/^[^"]*"\(.*\)"[^"]*$/\1/p' > "$DIR/identities"
    [[ -s "$DIR/identities" ]] || die "the certificate holds no valid signing identity"
    while IFS= read -r name; do echo "::add-mask::$name"; done < "$DIR/identities"
    echo "APPLE_IDENTITY_NAME=$(head -n 1 "$DIR/identities")" >> "${GITHUB_ENV:?}"
    echo "apple-ci-signing: imported $(grep -c . "$DIR/identities") signing identity."
    ;;
  profile)
    bundle="${2:-}"
    [[ -n "$bundle" ]] || die "usage: apple-ci-signing.sh profile <bundle id>"
    [[ -n "${APPLE_PROVISIONING_PROFILE_BASE64:-}" ]] || die "the provisioning profile secret is empty"
    [[ "${APPLE_TEAM_ID:-}" =~ ^[A-Z0-9]{10}$ ]] || die "APPLE_TEAM_ID must be the 10-character team ID"
    private_dir
    decode "$APPLE_PROVISIONING_PROFILE_BASE64" > "$DIR/app.mobileprovision"
    security cms -D -i "$DIR/app.mobileprovision" > "$DIR/profile.plist"
    field() { /usr/libexec/PlistBuddy -c "Print :$1" "$DIR/profile.plist" 2>/dev/null; }
    name="$(field Name)" || die "the profile has no name"
    uuid="$(field UUID)" || die "the profile has no UUID"
    [[ "$uuid" =~ ^[0-9A-Fa-f-]{36}$ ]] || die "the profile UUID looks wrong"
    [[ "$(field TeamIdentifier:0)" == "$APPLE_TEAM_ID" ]] || die "the profile belongs to another team than APPLE_TEAM_ID"
    [[ "$(field Entitlements:application-identifier)" == "$APPLE_TEAM_ID.$bundle" ]] || die "the profile is not for $bundle"
    if field ProvisionedDevices > /dev/null || field ProvisionsAllDevices > /dev/null ||
      [[ "$(field Entitlements:get-task-allow || true)" == true ]]; then
      die "the profile is not an App Store distribution profile"
    fi
    echo "::add-mask::$name"
    for folder in "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles" "$HOME/Library/MobileDevice/Provisioning Profiles"; do
      mkdir -p "$folder"
      cp "$DIR/app.mobileprovision" "$folder/$uuid.mobileprovision"
      echo "$folder/$uuid.mobileprovision" >> "$INSTALLED"
    done
    echo "APPLE_PROFILE_NAME=$name" >> "${GITHUB_ENV:?}"
    echo "apple-ci-signing: installed the App Store profile for $bundle."
    ;;
  cleanup)
    if [[ -f "$INSTALLED" ]]; then
      while IFS= read -r file; do rm -f "$file"; done < "$INSTALLED"
    fi
    if [[ -f "$KEYCHAIN" ]]; then security delete-keychain "$KEYCHAIN" || true; fi
    rm -rf "$DIR"
    ;;
  *)
    die "usage: apple-ci-signing.sh keychain | profile <bundle id> | cleanup"
    ;;
esac
