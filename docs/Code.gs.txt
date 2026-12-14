// طلّة · Talla — خادم المناسبات (Google Apps Script). انسخ هذا الملف كاملاً في Code.gs
// الصور تنحفظ في Google Drive حقك فقط. لا تعدّل شيء هنا.

/* طلّة Talla — منطق الخادم المشترك (Google Apps Script وخادم التجربة المحلي يستخدمون نفس الملف).
   الخادم ما يشوف أي صورة سيلفي: يستقبل بصمة الوجه (128 رقماً) من جوال الضيف، يقارنها
   ببصمات وجوه صور المناسبة، ويرجّع للضيف أرقام صوره هو فقط. البصمة ما تنحفظ. */

var TALLA_VERSION = "pilot-1.0";
var SURE = 0.42, MAYBE = 0.5, SUPPORT = 0.47;
var DESC_BYTES = 256; // 128 رقم × 2 بايت
var LIMITS = { name: 80, sub: 80, studio: 60, code: 12, logo: 40000, img: 12 * 1024 * 1024, faces: 80 };

/* ───── البصمات: 128 رقم Int16 (القيمة × 32767) بترتيب little-endian، مرمّزة base64 ───── */
function decodeDescs(bytes, count) {
  // bytes: مصفوفة أرقام (في Apps Script تكون موقّعة -128..127)
  var out = [];
  for (var k = 0; k < count; k++) {
    var d = new Array(128), o = k * DESC_BYTES;
    for (var i = 0; i < 128; i++) {
      var lo = bytes[o + i * 2] & 255, hi = bytes[o + i * 2 + 1] & 255;
      var v = (hi << 8) | lo; if (v >= 32768) v -= 65536;
      d[i] = v / 32767;
    }
    out.push(d);
  }
  return out;
}
function distance(a, b) {
  var s = 0;
  for (var i = 0; i < 128; i++) { var x = a[i] - b[i]; s += x * x; }
  return Math.sqrt(s);
}

/* مطابقة الضيف (نفس منطق نسخة العرض v0.6.1 اللي جربناه على صورك):
   الوجه القريب جداً من السيلفي نعتمده. الوجه الشبيه (المنطقة الرمادية) نقبله فقط
   إذا كان قريب أيضاً من وجه الضيف في صوره الأكيدة. إذا ما في ولا صورة أكيدة نعرض
   الأقرب كـ«قد تكون أنت؟». */
function findGuest(gd, photos) {
  var best = [];
  for (var i = 0; i < photos.length; i++) {
    var p = photos[i], dist = Infinity, face = null;
    for (var j = 0; j < p.faces.length; j++) {
      var x = distance(gd, p.faces[j].d);
      if (x < dist) { dist = x; face = p.faces[j]; }
    }
    if (dist < MAYBE) best.push({ p: p, dist: dist, face: face });
  }
  var sure = best.filter(function (m) { return m.dist < SURE; });
  var guess = !sure.length && best.length > 0;
  if (guess) sure = [best.reduce(function (a, b) { return a.dist < b.dist ? a : b; })];
  var anchors = sure.map(function (m) { return m.face.d; });
  var support = function (d) { return anchors.reduce(function (s, a) { return Math.min(s, distance(a, d)); }, 0.5); };
  var out = best.filter(function (m) { return sure.indexOf(m) >= 0 || (m.dist + support(m.face.d)) / 2 < SUPPORT; });
  // الترتيب: الأقرب أولاً، مع أفضلية بسيطة للوجه الأكبر في الصورة
  var rank = function (m) { return m.dist - Math.min(0.12, m.face.b[2] * 0.4); };
  out.sort(function (a, b) { return rank(a) - rank(b); });
  return { list: out, unsure: guess };
}

/* ───── أدوات صغيرة ───── */
function str(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max); }
function rid(n) {
  var abc = "abcdefghijkmnpqrstuvwxyz23456789", s = "";
  for (var i = 0; i < n; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return s;
}
function fail(code) { var e = new Error(code); e.talla = code; throw e; }
function pubEvent(ev, withPrivate) {
  var o = {
    id: ev.id, name: ev.name, sub: ev.sub, closed: !!ev.closed, group: ev.group !== false,
    studio: ev.studio || "", brand: ev.brand !== false, design: ev.design || {}, logo: ev.logo || "",
    needCode: !!ev.code, photos: ev.photos || 0, faces: ev.faces || 0, created: ev.created,
  };
  if (withPrivate) { o.code = ev.code || ""; o.guests = ev.guests || 0; o.found = ev.found || 0; o.searches = ev.searches || 0; }
  return o;
}
function parseFaces(row, store) {
  // row: { f, at, w, h, meta: [{b,s,q}], desc: base64 , removed }
  var ds = row.meta.length ? decodeDescs(store.b64bytes(row.desc), row.meta.length) : [];
  return row.meta.map(function (m, i) { return { b: m.b, s: m.s, q: m.q, d: ds[i] }; });
}

/* ───── معالجة الطلبات. store = طبقة التخزين (Drive/Sheets في Apps Script، أو الذاكرة في التجربة المحلية) ───── */
function handle(a, p, store) {
  p = p || {};
  var studio = function () {
    var k = store.getKey();
    if (!k) fail("not_claimed");
    if (!p.key || String(p.key) !== k) fail("bad_key");
  };
  var event = function (id) { var ev = store.getEvent(String(id || "")); if (!ev) fail("no_event"); return ev; };
  var guestGate = function (ev) {
    if (ev.closed) fail("closed");
    if (ev.code && String(p.code || "").trim() !== String(ev.code)) fail("bad_code");
  };

  switch (a) {
    case "ping": return { v: TALLA_VERSION, claimed: !!store.getKey() };

    /* ── المصور ── */
    case "claim": return store.lock(function () {
      if (store.getKey()) fail("claimed");
      var k = rid(24); store.setKey(k);
      return { key: k, account: store.account() };
    });
    case "check": studio(); return { account: store.account(), v: TALLA_VERSION };
    case "events": studio(); return { events: store.listEvents().map(function (e) { return pubEvent(e, true); }) };
    case "create": studio(); return store.lock(function () {
      var name = str(p.name, LIMITS.name); if (!name) fail("bad_input");
      var ev = { id: rid(10), name: name, sub: str(p.sub, LIMITS.sub), created: Date.now(), closed: false, code: "", group: true,
        studio: str(p.studio, LIMITS.studio), brand: true, design: {}, logo: "", photos: 0, faces: 0, guests: 0, found: 0, searches: 0 };
      store.createEvent(ev);
      return { event: pubEvent(ev, true) };
    });
    case "update": studio(); return store.lock(function () {
      var ev = event(p.id), x = p.patch || {};
      if ("name" in x) { var n = str(x.name, LIMITS.name); if (n) ev.name = n; }
      if ("sub" in x) ev.sub = str(x.sub, LIMITS.sub);
      if ("studio" in x) ev.studio = str(x.studio, LIMITS.studio);
      if ("code" in x) ev.code = str(x.code, LIMITS.code);
      if ("closed" in x) ev.closed = !!x.closed;
      if ("group" in x) ev.group = !!x.group;
      if ("brand" in x) ev.brand = !!x.brand;
      if ("design" in x && x.design && typeof x.design === "object") {
        // نحفظ حقول التصميم المعروفة فقط وبطول محدود (خلية Sheets حدها 50 ألف حرف ومعها الشعار)
        var d = {}; ["template", "title", "subtitle", "phrase", "customAr", "customEn", "languages"].forEach(function (k) { if (k in x.design) d[k] = str(x.design[k], 120); });
        d.logoPlate = !!x.design.logoPlate; ev.design = d;
      }
      if ("logo" in x) { var lg = String(x.logo || ""); if (lg && (lg.length > LIMITS.logo || !/^data:image\/(png|jpeg|webp);base64,/.test(lg))) fail("logo_big"); ev.logo = lg; }
      store.saveEvent(ev);
      return { event: pubEvent(ev, true) };
    });
    case "upload": {
      studio();
      var ev = event(p.id);
      var img = String(p.img || ""); if (!img || img.length > LIMITS.img) fail("bad_image");
      var faces = Array.isArray(p.faces) ? p.faces.slice(0, LIMITS.faces) : [];
      var meta = faces.map(function (f) {
        return { b: (f.b || []).slice(0, 4).map(function (v) { return Math.round(+v * 10000) / 10000; }), s: +f.s || 0, q: f.q ? 1 : 0 };
      });
      var desc = String(p.desc || "");
      var bytes = desc ? store.b64bytes(desc) : [];
      if (bytes.length !== meta.length * DESC_BYTES) fail("bad_faces");
      // نحفظ الصورة أولاً (أبطأ خطوة) بدون قفل، ثم نضيف سطرها في الفهرس داخل القفل
      var f = store.savePhoto(ev, img, str(p.name, 60) || ("talla-" + Date.now() + ".jpg"));
      return store.lock(function () {
        var e2 = event(p.id);
        var row = { f: f, at: Date.now(), w: +p.w || 0, h: +p.h || 0, meta: meta, desc: desc };
        store.appendRow(e2, row);
        e2.photos = (e2.photos || 0) + 1; e2.faces = (e2.faces || 0) + meta.length;
        store.saveEvent(e2);
        return { f: f, at: row.at, photos: e2.photos, faces: e2.faces };
      });
    }
    case "photos": {
      studio(); var ev = event(p.id);
      return { photos: store.rows(ev).filter(function (r) { return !r.removed; }).map(function (r) {
        return { f: r.f, at: r.at, w: r.w, h: r.h, faces: r.meta.map(function (m) { return m.b; }) };
      }), event: pubEvent(ev, true) };
    }
    case "remove": studio(); return store.lock(function () {
      var ev = event(p.id), r = store.removeRow(ev, String(p.f || ""));
      if (!r) fail("no_photo");
      ev.photos = Math.max(0, (ev.photos || 0) - 1); ev.faces = Math.max(0, (ev.faces || 0) - r.meta.length);
      store.saveEvent(ev); store.trashPhoto(ev, r.f);
      return { photos: ev.photos, faces: ev.faces };
    });

    /* ── الضيف ── */
    case "event": { var ev = event(p.id); return { event: pubEvent(ev, false) }; }
    case "find": {
      var ev = event(p.id); guestGate(ev);
      var gb = store.b64bytes(String(p.d || ""));
      if (gb.length !== DESC_BYTES) fail("bad_input");
      var gd = decodeDescs(gb, 1)[0];
      var photos = [];
      store.rows(ev).forEach(function (r) {
        if (r.removed || !r.meta.length) return;
        if (ev.group === false && r.meta.length > 1) return;
        photos.push({ f: r.f, at: r.at, w: r.w, h: r.h, faces: parseFaces(r, store) });
      });
      var res = findGuest(gd, photos);
      var gid = str(p.gid, 24);
      if (gid) store.lock(function () {
        var e2 = event(p.id), st = store.guestSeen(e2, gid, res.unsure ? 0 : res.list.length);
        e2.searches = (e2.searches || 0) + 1;
        if (st.isNew) e2.guests = (e2.guests || 0) + 1;
        if (st.becameFound) e2.found = (e2.found || 0) + 1;
        store.saveEvent(e2);
      });
      return {
        unsure: res.unsure, photos: photos.length,
        faces: photos.reduce(function (s, x) { return s + x.faces.length; }, 0),
        list: res.list.map(function (m) { return { f: m.p.f, at: m.p.at, w: m.p.w, h: m.p.h, b: m.face.b, x: Math.round(m.dist * 1000) / 1000 }; }),
      };
    }
    case "photo": {
      var ev = event(p.id); guestGate(ev);
      var r = store.rows(ev).filter(function (x) { return x.f === String(p.f || "") && !x.removed; })[0];
      if (!r) fail("no_photo");
      return { mime: "image/jpeg", data: store.readPhoto(ev, r.f) };
    }
  }
  fail("bad_action");
}


/* طلّة Talla — طبقة التخزين في Google Apps Script.
   كل شيء داخل حساب Google اللي ينشر هذا الكود: مجلد «Talla · طلّة» في Drive، فيه مجلد لكل مناسبة
   (الصور، كل صورة رابطها «أي أحد معه الرابط يشوف») وجدول Sheets خاص (غير مشارك) فيه فهرس الوجوه. */

var PROPS = PropertiesService.getScriptProperties();

function tallaRoot_() {
  var id = PROPS.getProperty("ROOT");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder("Talla · طلّة");
  PROPS.setProperty("ROOT", f.getId());
  return f;
}
function tallaSS_() {
  var id = PROPS.getProperty("DATA");
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  var ss = SpreadsheetApp.create("Talla data — لا تعدّل يدوياً");
  var file = DriveApp.getFileById(ss.getId());
  file.moveTo(tallaRoot_());
  var ev = ss.getSheets()[0]; ev.setName("events"); ev.appendRow(["id", "json"]);
  ss.insertSheet("guests").appendRow(["event", "guest", "first", "last", "found"]);
  PROPS.setProperty("DATA", ss.getId());
  return ss;
}
function findRow_(sheet, col, value) {
  var hit = sheet.getRange(1, col, Math.max(1, sheet.getLastRow()), 1).createTextFinder(String(value)).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}

var GasStore = {
  getKey: function () { return PROPS.getProperty("TALLA_KEY") || ""; },
  setKey: function (k) { PROPS.setProperty("TALLA_KEY", k); tallaSS_(); },
  account: function () { try { return Session.getEffectiveUser().getEmail(); } catch (e) { return ""; } },
  lock: function (fn) {
    var l = LockService.getScriptLock();
    if (!l.tryLock(30000)) { var e = new Error("busy"); e.talla = "busy"; throw e; }
    try { return fn(); } finally { l.releaseLock(); }
  },
  b64bytes: function (s) { return Utilities.base64Decode(s); },

  listEvents: function () {
    var v = tallaSS_().getSheetByName("events").getDataRange().getValues();
    var out = [];
    for (var i = 1; i < v.length; i++) { try { out.push(JSON.parse(v[i][1])); } catch (e) {} }
    return out.sort(function (a, b) { return b.created - a.created; });
  },
  getEvent: function (id) {
    if (!/^[a-z0-9]{6,16}$/.test(id)) return null;
    var sh = tallaSS_().getSheetByName("events"), r = findRow_(sh, 1, id);
    if (!r || r < 2) return null;
    try { return JSON.parse(sh.getRange(r, 2).getValue()); } catch (e) { return null; }
  },
  createEvent: function (ev) {
    var folder = tallaRoot_().createFolder(ev.name + " · " + ev.id);
    ev.folder = folder.getId();
    var ss = tallaSS_();
    ss.insertSheet("p_" + ev.id).appendRow(["file", "at", "w", "h", "meta", "desc", "removed"]);
    ss.getSheetByName("events").appendRow([ev.id, JSON.stringify(ev)]);
  },
  saveEvent: function (ev) {
    var sh = tallaSS_().getSheetByName("events"), r = findRow_(sh, 1, ev.id);
    if (r > 1) sh.getRange(r, 2).setValue(JSON.stringify(ev));
  },

  savePhoto: function (ev, b64, name) {
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), "image/jpeg", name);
    var file = DriveApp.getFolderById(ev.folder).createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return file.getId();
  },
  readPhoto: function (ev, f) { return Utilities.base64Encode(DriveApp.getFileById(f).getBlob().getBytes()); },
  trashPhoto: function (ev, f) { try { DriveApp.getFileById(f).setTrashed(true); } catch (e) {} },

  appendRow: function (ev, row) {
    // «d:» قبل البصمة عشان Sheets ما يحسب نص يبدأ بـ + كمعادلة
    tallaSS_().getSheetByName("p_" + ev.id).appendRow([row.f, row.at, row.w, row.h, JSON.stringify(row.meta), "d:" + row.desc, 0]);
  },
  rows: function (ev) {
    var sh = tallaSS_().getSheetByName("p_" + ev.id); if (!sh) return [];
    var v = sh.getDataRange().getValues(), out = [];
    for (var i = 1; i < v.length; i++) {
      var meta = []; try { meta = JSON.parse(v[i][4] || "[]"); } catch (e) {}
      out.push({ f: String(v[i][0]), at: +v[i][1], w: +v[i][2], h: +v[i][3], meta: meta, desc: String(v[i][5] || "").replace(/^d:/, ""), removed: +v[i][6] === 1 });
    }
    return out;
  },
  removeRow: function (ev, f) {
    var sh = tallaSS_().getSheetByName("p_" + ev.id), r = findRow_(sh, 1, f);
    if (r < 2) return null;
    var v = sh.getRange(r, 1, 1, 7).getValues()[0];
    if (+v[6] === 1) return null;
    sh.getRange(r, 7).setValue(1);
    var meta = []; try { meta = JSON.parse(v[4] || "[]"); } catch (e) {}
    return { f: String(v[0]), meta: meta };
  },
  guestSeen: function (ev, gid, found) {
    var sh = tallaSS_().getSheetByName("guests"), key = ev.id + ":" + gid, r = findRow_(sh, 2, key), now = Date.now();
    if (!r) { sh.appendRow([ev.id, key, now, now, found]); return { isNew: true, becameFound: found > 0 }; }
    var prev = +sh.getRange(r, 5).getValue() || 0;
    sh.getRange(r, 4, 1, 2).setValues([[now, Math.max(prev, found)]]);
    return { isNew: false, becameFound: prev === 0 && found > 0 };
  },
};

function tallaRun_(a, p) {
  try {
    return { ok: true, r: handle(a, p, GasStore) };
  } catch (e) {
    var code = e && e.talla;
    if (!code) {
      var m = String(e && e.message || e);
      code = /too many|busy|lock|timed out|Service unavailable/i.test(m) ? "busy" : "server";
      console.error(m);
    }
    return { ok: false, err: code };
  }
}
function tallaOut_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e) {
  var q = (e && e.parameter) || {};
  if (!q.a) return tallaOut_({ ok: true, r: { talla: TALLA_VERSION } });
  var p = {}; try { p = JSON.parse(q.p || "{}"); } catch (x) {}
  return tallaOut_(tallaRun_(q.a, p));
}
function doPost(e) {
  var body = {}; try { body = JSON.parse(e.postData.contents); } catch (x) { return tallaOut_({ ok: false, err: "bad_input" }); }
  return tallaOut_(tallaRun_(body.a, body.p || {}));
}

/* شغّل هذي الدالة مرة وحدة من المحرر (زر Run) عشان Google تطلب الموافقة وتجهّز المجلد والجدول. */
function setupTalla() {
  tallaSS_();
  Logger.log("Talla ready. Folder: " + tallaRoot_().getUrl());
}
