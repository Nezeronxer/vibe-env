#!/bin/sh
# Regenerate the desktop bundle from the same vector used in the UI.
# Requires librsvg (rsvg-convert) and Tauri CLI 2. PNGs are committed for offline builds.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
svg=ui/icons/nightshift.svg
rsvg-convert -w 1024 "$svg" -o "$tmp/icon.png"
"${TAURI_CLI:-tauri}" icon "$tmp/icon.png" -o "$tmp/out"
# Allow space around the tile on the macOS Dock.
rsvg-convert -w 824 --page-width 1024 --page-height 1024 --left 100 --top 100 "$svg" -o "$tmp/mac.png"
"${TAURI_CLI:-tauri}" icon "$tmp/mac.png" -o "$tmp/mac"
# A template image inherits the macOS menu bar's foreground colour.
{
  echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="11 7 106 106">'
  sed -n '/<g id="mark"/,/<\/g>/p' "$svg" | sed 's/fill="[^"]*"/fill="black"/g'
  echo '</svg>'
} | rsvg-convert -w 44 -h 44 -o "$tmp/tray.png"
for name in 32x32.png 128x128.png 128x128@2x.png icon.png icon.ico; do
  cp "$tmp/out/$name" "app/icons/$name"
done
cp "$tmp/mac/icon.icns" app/icons/
cp "$tmp/tray.png" app/icons/
# Keep the original desktop source path usable by external packaging tools.
cp "$svg" app/icon.svg
