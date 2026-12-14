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
