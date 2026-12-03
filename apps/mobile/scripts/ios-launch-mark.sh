#!/usr/bin/env bash
# Rebuilds the mark on the iOS launch screen (Assets.xcassets/LaunchMark.imageset) from
# apps/mobile/icon/mark.svg.
#
#   apps/mobile/scripts/ios-launch-mark.sh
#
# Needs librsvg (rsvg-convert). The storyboard draws the mark 144 pt square, centred on the app's
# own background colour, so these are 144 px at 1x, 2x and 3x.
set -euo pipefail

MOBILE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$MOBILE/ios/App/App/Assets.xcassets/LaunchMark.imageset"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

command -v rsvg-convert >/dev/null || { echo "rsvg-convert (librsvg) not found" >&2; exit 1; }

# mark.svg leaves a wide margin for the app icon. This square is its drawn area, so the mark sits
# in the optical middle of the screen.
sed 's/width="1024" height="1024" viewBox="0 0 1024 1024"/width="720" height="720" viewBox="152 189 720 720"/' \
  "$MOBILE/icon/mark.svg" > "$TMP/mark.svg"
grep -q 'viewBox="152 189 720 720"' "$TMP/mark.svg" || { echo "mark.svg changed shape: update the crop" >&2; exit 1; }

mkdir -p "$OUT"
rsvg-convert -w 144 -h 144 "$TMP/mark.svg" -o "$OUT/launch-mark.png"
rsvg-convert -w 288 -h 288 "$TMP/mark.svg" -o "$OUT/launch-mark@2x.png"
rsvg-convert -w 432 -h 432 "$TMP/mark.svg" -o "$OUT/launch-mark@3x.png"

echo "launch mark written to $OUT"
