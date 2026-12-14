#!/bin/sh
# يضيف رقم نسخة لروابط ملفات الموقع عشان الجوالات تاخذ النسخة الجديدة بدل المحفوظة.
cd "$(dirname "$0")/.." || exit 1
v=$(date -u +%Y%m%d%H%M)
for f in index.html g.html setup.html; do
  sed -i -E "s#((src|href)=\"(js/[a-z0-9]+|lib/[a-z0-9]+|styles))\.(js|css)(\?v=[0-9]+)?\"#\1.\4?v=$v\"#g" "$f"
done
echo "stamped $v"
