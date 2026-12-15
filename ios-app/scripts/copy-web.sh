#!/usr/bin/env bash
# Copies the studio (the same code as the web pilot) into the iPhone app's bundle.
# Nothing is loaded from the internet at start: the app runs these files from the phone.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
OUT="$HERE/www"
rm -rf "$OUT"; mkdir -p "$OUT"
cp "$ROOT/index.html" "$ROOT/styles.css" "$ROOT/privacy.html" "$ROOT/terms.html" "$OUT/"
cp -R "$ROOT/js" "$ROOT/lib" "$ROOT/models" "$ROOT/fonts" "$ROOT/img" "$OUT/"
# test-only helpers never ship
rm -f "$OUT/js/shots.js.map"
echo "web files copied to $OUT ($(du -sh "$OUT" | cut -f1))"
