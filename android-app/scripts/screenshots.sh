#!/usr/bin/env bash
# Runs the app in an Android emulator and saves Google Play screenshots (Arabic and English).
# Usage: screenshots.sh <app-debug.apk> <output folder>
set -uo pipefail
APK="$1"; OUT="$2"; mkdir -p "$OUT"
PKG=com.tallaphoto.app
adb wait-for-device
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb install -r "$APK" || { echo "install failed"; exit 0; }
# a clean status bar: 9:41, full battery, full signal, no notifications
adb shell settings put global sysui_demo_allowed 1
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null 2>&1 || true; }
demo enter; demo clock -e hhmm 0941; demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4; demo network -e mobile show -e level 4 -e datatype none; demo notifications -e visible false
shot() { adb shell am force-stop $PKG; adb shell am start -n $PKG/.MainActivity --es tallaShot "$1" --es tallaShotLang "$2" >/dev/null; }
adb logcat -c
# warm-up: the first start after install is slow (web view start-up)
shot home ar; sleep 30
for LANG in ar en; do
  for SHOT in welcome home event poster plans; do
    for TRY in 1 2 3; do
      shot "$SHOT" "$LANG"; sleep $((14 + TRY * 6))
      adb exec-out screencap -p > "$OUT/$LANG-$SHOT.png"
      # a nearly empty picture means the screen was still loading: take it again
      [ "$(stat -c %s "$OUT/$LANG-$SHOT.png")" -gt 300000 ] && break
    done
    echo "saved $LANG-$SHOT (try $TRY)"
  done
done
# web page errors from the app, if any
adb logcat -d -s Capacitor/Console:* Capacitor:* chromium:* AndroidRuntime:E > "$OUT/../logcat.txt" 2>&1 || true
