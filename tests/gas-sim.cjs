// يشغّل dist/Code.gs كما هو داخل محاكاة لخدمات Google Apps Script (Drive, Sheets, Lock, Properties…)
// المحاكاة صارمة في الأشياء اللي تكسر في Google: حد 50 ألف حرف للخلية، نص يبدأ بـ = أو + يتحول معادلة، والبايتات الموقّعة.
const fs = require("fs"), vm = require("vm"), path = require("path");

function makeEnv() {
  let nid = 1; const id = (p) => p + (nid++).toString(36).padStart(6, "0") + "x".repeat(20);
  const files = new Map(), folders = new Map(), sheetsById = new Map();
  const props = new Map();
  const cell = (v) => {
    if (typeof v === "string") {
      if (v.length > 50000) throw new Error("Your input contains more than the maximum of 50000 characters in a single cell.");
      if (/^[=+]/.test(v)) return "#ERROR!";
      if (/^-?\d+(\.\d+)?$/.test(v)) return +v;
    }
    return v;
  };
  function Sheet(name) {
    const rows = [];
    const S = {
      _rows: rows, name,
      setName(n) { S.name = n; return S; }, getName() { return S.name; },
      appendRow(r) { rows.push(r.map(cell)); return S; },
      getLastRow() { return rows.length; },
      getDataRange() { return { getValues: () => rows.map((r) => r.slice()) }; },
      getRange(r, c, nr = 1, nc = 1) {
        const R = {
          getValue: () => (rows[r - 1] || [])[c - 1] ?? "",
          setValue: (v) => { rows[r - 1][c - 1] = cell(v); return R; },
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? "")),
          setValues: (vs) => { vs.forEach((row, i) => row.forEach((v, j) => { rows[r - 1 + i][c - 1 + j] = cell(v); })); return R; },
          createTextFinder: (txt) => {
            let whole = false;
            const F = { matchEntireCell: (b) => { whole = b; return F; }, findNext: () => {
              for (let i = 0; i < nr; i++) { const v = String((rows[r - 1 + i] || [])[c - 1] ?? ""); if (whole ? v === txt : v.includes(txt)) return { getRow: () => r + i }; }
              return null;
            } };
            return F;
          },
        };
        return R;
      },
    };
    return S;
  }
  function Spreadsheet(name) {
    const sid = id("ss"), sheets = [Sheet("Sheet1")];
    const SS = { getId: () => sid, getSheets: () => sheets, getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
      insertSheet: (n) => { if (sheets.find((s) => s.name === n)) throw new Error("exists"); const s = Sheet(n); sheets.push(s); return s; } };
    sheetsById.set(sid, SS);
    files.set(sid, { id: sid, name, parent: null, blob: null, sharing: null, trashed: false });
    return SS;
  }
  function FileObj(f) {
    return { getId: () => f.id, getBlob: () => ({ getBytes: () => f.bytes }), setSharing: (a, p) => { f.sharing = a + "/" + p; },
      setTrashed: (b) => { f.trashed = b; }, moveTo: (folder) => { f.parent = folder.getId(); } };
  }
  function Folder(name, parent) {
    const fid = id("fo"); const o = { id: fid, name, parent };
    folders.set(fid, o);
    const F = { getId: () => fid, getUrl: () => "https://drive.google.com/drive/folders/" + fid,
      createFolder: (n) => Folder(n, fid),
      createFile: (blob) => { const f = { id: id("fi"), name: blob.name, parent: fid, bytes: blob.bytes, sharing: null, trashed: false }; files.set(f.id, f); return FileObj(f); } };
    o.api = F; return F;
  }
  const toSigned = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
  let lockHeld = false, lockBusy = false;
  const ctx = {
    console: { error: () => {}, log: () => {} },
    Logger: { log: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)) }) },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: "ANYONE_WITH_LINK" }, Permission: { VIEW: "VIEW" },
      createFolder: (n) => Folder(n, null),
      getFolderById: (i) => { const o = folders.get(i); if (!o) throw new Error("no folder"); return o.api; },
      getFileById: (i) => { const f = files.get(i); if (!f) throw new Error("no file"); return FileObj(f); },
    },
    SpreadsheetApp: { create: (n) => Spreadsheet(n), openById: (i) => { const s = sheetsById.get(i); if (!s) throw new Error("no ss"); return s; } },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (lockBusy || lockHeld) return false; lockHeld = true; return true; }, releaseLock: () => { lockHeld = false; } }) },
    Utilities: {
      base64Decode: (s) => toSigned(Buffer.from(s, "base64")),
      base64Encode: (bytes) => Buffer.from(bytes.map((b) => b & 255)).toString("base64"),
      newBlob: (bytes, mime, name) => ({ bytes: Buffer.from(bytes.map((b) => b & 255)), mime, name }),
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => "talla.events@gmail.com" }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ setMimeType: () => ({ text: s }) }) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../dist/Code.gs"), "utf8"), ctx, { filename: "Code.gs" });
  const post = (a, p) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ a, p }) } }).text);
  const get = (a, p) => JSON.parse(ctx.doGet({ parameter: a ? { a, p: JSON.stringify(p || {}) } : {} }).text);
  return { ctx, post, get, files, folders, sheetsById, props, setLockBusy: (b) => { lockBusy = b; } };
}
module.exports = { makeEnv };

if (require.main === module) {
  const N = require("./faces-node.cjs");
  const cache = JSON.parse(fs.readFileSync(path.join(__dirname, ".cache-bbt.json")));
  const people = ["amy", "bernadette", "howard", "leonard", "penny", "raj", "sheldon", "stuart"];
  const env = makeEnv(); const { post, get } = env;
  let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL:", m); } else console.log("ok  ", m); };
  ok(get().r.talla === "pilot-1.0", "doGet without action answers version");
  ok(env.ctx.setupTalla() === undefined && env.props.get("DATA"), "setupTalla creates folder and data sheet");
  const pg = get("ping", {}); ok(pg.ok && pg.r.claimed === false, "ping: not claimed yet");
  const cl = post("claim", {}); ok(cl.ok && cl.r.key.length === 24 && cl.r.account === "talla.events@gmail.com", "claim gives a 24-char key");
  ok(post("claim", {}).err === "claimed", "second claim refused");
  const key = cl.r.key;
  ok(post("events", { key: "wrong" }).err === "bad_key", "wrong key refused");
  const ev = post("create", { key, name: "زفاف تجربة", sub: "١٤ ديسمبر", studio: "استوديو حسن" }).r.event;
  ok(ev && /^[a-z0-9]{10}$/.test(ev.id), "create event");
  // شعار كبير: يُرفض بدل ما يكسر الخلية
  ok(post("update", { key, id: ev.id, patch: { logo: "data:image/png;base64," + "A".repeat(41000) } }).err === "logo_big", "oversize logo refused");
  ok(post("update", { key, id: ev.id, patch: { logo: "data:image/png;base64," + "A".repeat(39000), design: { template: "noir", title: "x".repeat(5000) } } }).ok, "logo near limit + long design fits the 50k cell");
  const owner = {};
  const files = fs.readdirSync("/home/user/testimg/bbt").sort().filter((f) => !/1\.png$/.test(f));
  for (const f of files) {
    const a = cache[f];
    const r = post("upload", { key, id: ev.id, img: Buffer.from("jpeg:" + f).toString("base64"), w: a.w, h: a.h, faces: a.fs.map(({ b, s, q }) => ({ b, s, q })), desc: N.encode(a.fs.map((x) => x.d)), name: f });
    if (!r.ok) { ok(false, "upload " + f + " " + r.err); continue; }
    owner[r.r.f] = f;
  }
  const ph = post("photos", { key, id: ev.id }).r;
  ok(ph.photos.length === files.length, `all ${files.length} photos indexed`);
  const shared = [...env.files.values()].filter((f) => f.sharing);
  ok(shared.length === files.length && shared.every((f) => f.sharing === "ANYONE_WITH_LINK/VIEW"), "each photo shared view-only by link");
  // كل البصمات المخزنة سليمة (ما تحولت لمعادلة)
  const sheet = env.sheetsById.get(env.props.get("DATA")).getSheetByName("p_" + ev.id);
  ok(sheet._rows.slice(1).every((r) => String(r[5]).startsWith("d:") || r[5] === "d:"), "descriptors stored safely (no formula conversion)");
  let wrong = 0, missed = 0;
  for (const p of people) {
    const s = cache["selfie:" + p];
    const res = get("find", { id: ev.id, d: N.encode([s.d]), gid: "g" + p });
    const ind = res.r.list.map((m) => owner[m.f]).filter((f) => /png$/.test(f));
    wrong += ind.filter((f) => !f.startsWith(p)).length;
    missed += [2, 3, 4, 5].map((i) => p + i + ".png").filter((f) => !ind.includes(f)).length;
  }
  ok(wrong === 0, `no wrong individual photos via Apps Script (missed ${missed}/32)`);
  // نفس الضيف يرجع: ما ينحسب ضيف جديد
  get("find", { id: ev.id, d: N.encode([cache["selfie:amy"].d]), gid: "gamy" });
  const st = post("events", { key }).r.events[0];
  ok(st.guests === 8 && st.searches === 9, `guest counted once on return (guests ${st.guests}, searches ${st.searches}, found ${st.found})`);
  // تحميل صورة للضيف
  const f0 = Object.keys(owner)[0];
  const one = get("photo", { id: ev.id, f: f0 });
  ok(one.ok && Buffer.from(one.r.data, "base64").toString() === "jpeg:" + owner[f0], "guest can download a photo");
  // الحذف
  const rm = post("remove", { key, id: ev.id, f: f0 });
  ok(rm.ok && rm.r.photos === files.length - 1 && env.files.get(f0).trashed, "remove trashes the photo in Drive");
  ok(get("photo", { id: ev.id, f: f0 }).err === "no_photo", "removed photo no longer downloadable");
  // رمز الدخول والإقفال
  post("update", { key, id: ev.id, patch: { code: "2468" } });
  ok(get("event", { id: ev.id }).r.event.needCode === true && get("event", { id: ev.id }).r.event.code === undefined, "guest sees needCode but not the code");
  ok(get("find", { id: ev.id, d: N.encode([cache["selfie:amy"].d]) }).err === "bad_code", "find without code refused");
  ok(get("find", { id: ev.id, d: N.encode([cache["selfie:amy"].d]), code: "2468" }).ok, "find with code works");
  post("update", { key, id: ev.id, patch: { closed: true } });
  ok(get("find", { id: ev.id, d: N.encode([cache["selfie:amy"].d]), code: "2468" }).err === "closed", "closed event refuses guests");
  // الزحمة
  env.setLockBusy(true);
  ok(post("update", { key, id: ev.id, patch: { closed: false } }).err === "busy", "lock contention returns busy (client retries)");
  env.setLockBusy(false);
  ok(get("event", { id: "nope!" }).err === "no_event" && post("zzz", {}).err === "bad_action", "bad input handled");
  // بيانات مكسورة في الطلب
  ok(JSON.parse(env.ctx.doPost({ postData: { contents: "{oops" } }).text).err === "bad_input", "bad JSON body handled");
  ok(post("upload", { key, id: ev.id, img: "AAAA", faces: [{ b: [0, 0, 1, 1] }], desc: "" }).err === "bad_faces", "mismatched faces refused");
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  process.exit(fails ? 1 : 0);
}
