#!/bin/sh
# يبني ملف خادم Google (dist/Code.gs) من backend/core.js + backend/gas.js ويحط نسخة للموقع
set -e
cd "$(dirname "$0")/.."
mkdir -p dist
{ echo "// طلّة · Talla — خادم المناسبات (Google Apps Script). انسخ هذا الملف كاملاً في Code.gs"
  echo "// الصور تنحفظ في Google Drive حقك فقط. لا تعدّل شيء هنا."; echo
  sed '/^if (typeof module !== "undefined")/d' backend/core.js; echo
  cat backend/gas.js; } > dist/Code.gs
cp dist/Code.gs docs/Code.gs.txt
echo "built dist/Code.gs ($(wc -c < dist/Code.gs) bytes)"
