#!/usr/bin/env bash
# Runs the app in an iPhone 6.9" simulator and saves App Store screenshots (Arabic and English).
set -uo pipefail
DD="$1"; OUT="$2"; mkdir -p "$OUT"
APP="$(find "$DD/Build/Products" -name "App.app" -maxdepth 3 | head -1)"
DEV_TYPE="$(xcrun simctl list devicetypes | grep -E 'iPhone 1[6-9] Pro Max' | tail -1 | sed -E 's/.*\((com\.apple[^)]*)\).*/\1/')"
RUNTIME="$(xcrun simctl list runtimes | grep -E '^iOS' | tail -1 | sed -E 's/.* - (com\.apple[^ ]*).*/\1/')"
echo "device $DEV_TYPE runtime $RUNTIME app $APP"
UDID="$(xcrun simctl create talla-shots "$DEV_TYPE" "$RUNTIME")"
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b
xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 || true
xcrun simctl install "$UDID" "$APP"
# warm-up: the first launch after install is slow (web view start-up)
xcrun simctl launch "$UDID" com.tallaphoto.app -tallaShot home -tallaShotLang ar >/dev/null; sleep 25
for LANG in ar en; do
  for SHOT in welcome home event poster plans; do
    xcrun simctl terminate "$UDID" com.tallaphoto.app >/dev/null 2>&1 || true
    xcrun simctl launch "$UDID" com.tallaphoto.app -tallaShot "$SHOT" -tallaShotLang "$LANG" >/dev/null
    sleep 14
    xcrun simctl io "$UDID" screenshot "$OUT/$LANG-$SHOT.png" >/dev/null 2>&1 && echo "saved $LANG-$SHOT"
  done
done
xcrun simctl shutdown "$UDID" || true
