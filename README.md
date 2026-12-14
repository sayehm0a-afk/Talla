# طلّة Talla — نسخة تجربة الحفل

- الموقع الثابت في جذر المستودع (GitHub Pages من main /): `index.html` استوديو المصور، `g.html` صفحة الضيف، `setup.html` دليل تشغيل خادم Google.
- `backend/core.js` منطق الخادم المشترك، `backend/gas.js` طبقة Google Drive/Sheets. `tools/build.sh` يبني `dist/Code.gs`.
- قبل كل رفع شغّل `sh tools/stamp.sh` عشان الجوالات تاخذ النسخة الجديدة.
- `mock/server.js` خادم تجربة محلي (`PORT=8765 node mock/server.js`).
- الاختبارات: `node tests/gas-sim.cjs` (خادم Google بمحاكاة) و `node tests/e2e.cjs` (عدة أجهزة: مصورين + ٨ ضيوف).
  تحتاج `npm i jsdom @tensorflow/tfjs-node @vladmandic/face-api` وصور الاختبار في /home/user/testimg/bbt.
- الصور ما تنحفظ عند طلّة: تنحفظ في Google Drive حق المصور. بصمة وجه الضيف تبقى على جواله فقط.
