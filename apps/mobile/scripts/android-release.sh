#!/usr/bin/env bash
# Builds the Android release bundle and APK, then checks both for 16 KB page support
# (scripts/check-16kb.mjs; Google Play refuses updates without it from 2027-02-01).
# Signing comes from android/keystore.properties, or from the environment variables
# KEYSTORE_PATH, KEYSTORE_PASSWORD, KEY_ALIAS and KEY_PASSWORD. Without either, the outputs
# are unsigned and Google Play will not accept them. AVATAR_VERSION_CODE, when set, replaces the
# versionCode in app/build.gradle: Google Play takes each number once. This script never uploads
# anything and never creates a keystore.
#
#   apps/mobile/scripts/android-release.sh
set -euo pipefail

MOBILE="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$MOBILE/android"

cd "$ANDROID_DIR"
./gradlew --console=plain bundleRelease assembleRelease

AAB_DIR="$ANDROID_DIR/app/build/outputs/bundle/release"
APK_DIR="$ANDROID_DIR/app/build/outputs/apk/release"
AAB="$AAB_DIR/app-release.aab"
# The newest release APK is the one just built, signed or unsigned.
APK="$(ls -t "$APK_DIR"/*.apk | head -n 1)"

node "$MOBILE/scripts/check-16kb.mjs" "$APK"
node "$MOBILE/scripts/check-16kb.mjs" "$AAB"

for file in "$AAB" "$APK"; do
  echo "$file $(wc -c < "$file" | tr -d ' ') bytes"
done
