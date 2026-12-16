#!/usr/bin/env bash
# Copies the studio (the same code as the web pilot) into the Android app's bundle.
# Nothing is loaded from the internet at start: the app runs these files from the phone.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
OUT="$HERE/www"
rm -rf "$OUT"; mkdir -p "$OUT"
cp "$ROOT/index.html" "$ROOT/g.html" "$ROOT/styles.css" "$ROOT/privacy.html" "$ROOT/terms.html" "$OUT/"
cp -R "$ROOT/js" "$ROOT/lib" "$ROOT/models" "$ROOT/fonts" "$ROOT/img" "$OUT/"
# test-only helpers never ship
rm -f "$OUT/js/shots.js.map"
echo "web files copied to $OUT ($(du -sh "$OUT" | cut -f1))"
# the app's own copy of Capacitor's page-side library, loaded before everything else
cp "$HERE/node_modules/@capacitor/core/dist/capacitor.js" "$OUT/lib/capacitor.js"
for f in index.html g.html; do
  [ -f "$OUT/$f" ] || continue
  perl -0pi -e 's#<script src="js/config\.js#<script src="lib/capacitor.js"></script>\n<script src="js/config.js#' "$OUT/$f"
done
perl -0pi -e 's#</body>#<script src="js/native-guest.js"></script>\n</body>#' "$OUT/g.html"
