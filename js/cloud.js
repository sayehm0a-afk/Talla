/* طلّة Talla — data layer. Everything lives in the photographer's own Google Drive:
   Talla · طلّة/                      (private root, created by the app)
     profile.json                     (private: studio name, logo, language, event codes)
     <event folder>/                  (shared "anyone with the link can view")
       event.json                     (public event card: name, design, logo, shard list)
       idx-<device>-<n>.json          (face index shards, one writer each: no write conflicts)
       <photos>.jpg
   Guests read event.json + shards with the public reader and match the selfie on their own phone.
   Talla itself stores nothing. */
(function (root) {
  "use strict";
  var V = 1, SHARD_MAX = 60, DESC_BYTES = 256;
  var SURE = 0.42, MAYBE = 0.5, SUPPORT = 0.47;
  var LIM = { name: 80, sub: 80, studio: 60, code: 12, date: 10, logo: 60000, faces: 80 };

  function fail(code) { var e = new Error(code); e.code = code; throw e; }
  function str(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max); }
  function rid(n) { var a = "abcdefghijkmnpqrstuvwxyz23456789", s = ""; var r = new Uint8Array(n); (root.crypto || require("crypto").webcrypto).getRandomValues(r); for (var i = 0; i < n; i++) s += a.charAt(r[i] % a.length); return s; }
  function b64bytes(s) { var bin = (root.atob || function (x) { return Buffer.from(x, "base64").toString("binary"); })(s); var u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  async function sha256(text) {
    var c = (root.crypto && root.crypto.subtle) ? root.crypto : require("crypto").webcrypto;
    var h = await c.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(h), function (x) { return x.toString(16).padStart(2, "0"); }).join("");
  }
  function parse(text, fallback) { try { var o = JSON.parse(text); return o && typeof o === "object" ? o : fallback; } catch (e) { return fallback; } }

  /* ───── face matching (same rules we tested on Hassan's photos) ───── */
  function decodeDescs(bytes, count) {
    var out = [];
    for (var k = 0; k < count; k++) {
      var d = new Float32Array(128), o = k * DESC_BYTES;
      for (var i = 0; i < 128; i++) { var v = (bytes[o + i * 2 + 1] << 8) | bytes[o + i * 2]; if (v >= 32768) v -= 65536; d[i] = v / 32767; }
      out.push(d);
    }
    return out;
  }
  function distance(a, b) { var s = 0; for (var i = 0; i < 128; i++) { var x = a[i] - b[i]; s += x * x; } return Math.sqrt(s); }
  function findGuest(gd, photos) {
    var best = [];
    photos.forEach(function (p) {
      var dist = Infinity, face = null;
      p.faces.forEach(function (f) { var x = distance(gd, f.d); if (x < dist) { dist = x; face = f; } });
      if (dist < MAYBE) best.push({ p: p, dist: dist, face: face });
    });
    var sure = best.filter(function (m) { return m.dist < SURE; });
    var guess = !sure.length && best.length > 0;
    if (guess) sure = [best.reduce(function (a, b) { return a.dist < b.dist ? a : b; })];
    var anchors = sure.map(function (m) { return m.face.d; });
    var support = function (d) { return anchors.reduce(function (s, a) { return Math.min(s, distance(a, d)); }, 0.5); };
    var out = best.filter(function (m) { return sure.indexOf(m) >= 0 || (m.dist + support(m.face.d)) / 2 < SUPPORT; });
    var rank = function (m) { return m.dist - Math.min(0.12, m.face.b[2] * 0.4); };
    out.sort(function (a, b) { return rank(a) - rank(b); });
    return { list: out, unsure: guess };
  }

  /* rows of every shard, minus removed photos */
  function liveRows(shards) {
    var gone = {}, rows = [], seen = {};
    shards.forEach(function (s) { (s.rm || []).forEach(function (f) { gone[f] = 1; }); });
    shards.forEach(function (s) { (s.rows || []).forEach(function (r) { if (!gone[r.f] && !seen[r.f]) { seen[r.f] = 1; rows.push(r); } }); });
    return rows.sort(function (a, b) { return b.at - a.at; });
  }
  function counts(rows) { return { photos: rows.length, faces: rows.reduce(function (s, r) { return s + (r.m ? r.m.length : 0); }, 0) }; }

  var PUBLIC_KEYS = ["name", "sub", "date", "studio", "closed", "group", "brand", "design", "logo", "contact", "created"];
  /* the studio's own contact details, shown to guests on the poster and the photo page */
  var CONTACT_KEYS = ["phone", "whatsapp", "email", "website", "address", "instagram", "snapchat", "tiktok", "x"];
  function cleanContact(x) {
    var c = {};
    CONTACT_KEYS.forEach(function (k) {
      if (!x || !(k in x)) return;
      var v = str(x[k], k === "address" ? 120 : 80).trim();
      if (["instagram", "snapchat", "tiktok", "x"].indexOf(k) >= 0) v = v.replace(/^https?:\/\/[^/]+\//i, "").replace(/^@+/, "").replace(/[/?#].*$/, "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 40);
      if (k === "phone" || k === "whatsapp") v = v.replace(/[^0-9+]/g, "").slice(0, 16);
      if (k === "website") v = v.replace(/^https?:\/\//i, "").replace(/\s/g, "").slice(0, 80);
      if (v) c[k] = v;
    });
    return c;
  }
  var DESIGN_KEYS = ["template", "title", "subtitle", "phrase", "customAr", "customEn", "languages"];
  function cleanDesign(x) {
    var d = {}; DESIGN_KEYS.forEach(function (k) { if (x && k in x) d[k] = str(x[k], 120); });
    d.logoPlate = !!(x && x.logoPlate); d.contact = !(x && x.contact === false); return d;
  }
  function cleanLogo(lg) {
    lg = String(lg || "");
    if (lg && (lg.length > LIM.logo || !/^data:image\/(png|jpeg|webp);base64,/.test(lg))) fail("logo_big");
    return lg;
  }

  /* ═════════════ Studio: the photographer, signed in to their own Drive ═════════════ */
  function Studio(drive, opts) {
    opts = opts || {};
    this.d = drive;
    this.dev = opts.device || rid(6);
    this.local = opts.local || memLocal();
    this.cache = {};    // shard id -> shard object (this device's own shards)
    this.locks = {};
  }
  function memLocal() { var m = {}; return { get: function (k) { return m[k]; }, set: function (k, v) { m[k] = v; }, del: function (k) { delete m[k]; } }; }

  Studio.prototype._serial = function (key, fn) {
    var prev = this.locks[key] || Promise.resolve();
    var next = prev.then(fn, fn);
    this.locks[key] = next.catch(function () {});
    return next;
  };
  Studio.prototype.root = async function () {
    if (this._root) return this._root;
    var hit = await this.d.list({ app: { talla: "root" }, folder: true });
    this._root = hit.length ? hit[0].id : await this.d.mkdir("Talla · طلّة", null, { talla: "root" });
    return this._root;
  };
  Studio.prototype._profileFile = async function () {
    if (this._pf) return this._pf;
    var r = await this.root();
    var hit = await this.d.list({ app: { talla: "profile" }, parent: r });
    this._pf = hit.length ? hit[0].id : await this.d.create("profile.json", r, "application/json", JSON.stringify({ v: V, created: Date.now(), codes: {} }), { talla: "profile" });
    return this._pf;
  };
  Studio.prototype.profile = async function () {
    var p = parse(await this.d.read(await this._profileFile(), "text"), {});
    p.codes = p.codes || {};
    return p;
  };
  Studio.prototype.saveProfile = async function (patch) {
    var self = this;
    return this._serial("profile", async function () {
      var p = await self.profile();
      if ("studio" in patch) p.studio = str(patch.studio, LIM.studio);
      if ("logo" in patch) p.logo = cleanLogo(patch.logo);
      if ("lang" in patch) p.lang = patch.lang === "en" ? "en" : "ar";
      if ("plan" in patch) p.plan = str(patch.plan, 20);
      if ("codes" in patch) p.codes = patch.codes;
      if ("onboarded" in patch) p.onboarded = !!patch.onboarded;
      if ("contact" in patch) p.contact = cleanContact(patch.contact);
      if ("trialStart" in patch) p.trialStart = Number(patch.trialStart) || Date.now();
      if ("planAt" in patch) p.planAt = Number(patch.planAt) || 0;
      p.v = V; p.updated = Date.now();
      await self.d.write(await self._profileFile(), JSON.stringify(p), "application/json");
      return p;
    });
  };
  Studio.prototype.rootName = async function () { var r = await this.root(); return this.d.name ? this.d.name(r) : ""; };
  Studio.prototype.renameRoot = async function (name) { name = str(name, 60).trim(); if (!name) fail("bad_input"); if (this.d.rename) await this.d.rename(await this.root(), name); return name; };
  Studio.prototype.rootUrl = async function () { return this.d.folderUrl ? this.d.folderUrl(await this.root()) : ""; };

  /* ── events ── */
  Studio.prototype._card = async function (pub) { return parse(await this.d.read(pub, "text"), null); };
  Studio.prototype._shards = async function (card, own) {
    var self = this;
    var ids = (card && card.shards) || [];
    var list = await Promise.all(ids.map(function (id) {
      if (own && self.cache[id]) return self.cache[id];
      return self.d.read(id, "text").then(function (t) { return parse(t, { rows: [], rm: [] }); }, function (e) { if (e.code === "notfound") return { rows: [], rm: [] }; throw e; });
    }));
    return list;
  };
  Studio.prototype._event = function (folder, card, codes, rows) {
    var e = { id: folder.id, pub: folder.appProperties && folder.appProperties.pub };
    PUBLIC_KEYS.forEach(function (k) { e[k] = card ? card[k] : undefined; });
    e.design = e.design || {}; e.logo = e.logo || ""; e.closed = !!e.closed; e.group = e.group !== false; e.brand = e.brand !== false;
    e.code = (codes && codes[folder.id]) || "";
    if (rows) { var c = counts(rows); e.photos = c.photos; e.faces = c.faces; e.cover = rows.length ? rows[rows.length - 1].f : ""; e.latest = rows.length ? rows[0].f : ""; }
    return e;
  };
  Studio.prototype.events = async function () {
    var self = this, r = await this.root();
    var folders = await this.d.list({ app: { talla: "event" }, parent: r, folder: true });
    var prof = await this.profile();
    var out = await Promise.all(folders.map(async function (f) {
      var card = await self._card(f.appProperties.pub).catch(function () { return null; });
      if (!card) return null;
      var rows = liveRows(await self._shards(card, true).catch(function () { return []; }));
      return self._event(f, card, prof.codes, rows);
    }));
    return out.filter(Boolean).sort(function (a, b) { return (b.created || 0) - (a.created || 0); });
  };
  Studio.prototype.event = async function (id) {
    var all = await this.d.list({ app: { talla: "event" }, parent: await this.root(), folder: true });
    var f = all.filter(function (x) { return x.id === id; })[0];
    if (!f) fail("no_event");
    var card = await this._card(f.appProperties.pub); if (!card) fail("no_event");
    var rows = liveRows(await this._shards(card, true));
    var prof = await this.profile();
    return { event: this._event(f, card, prof.codes, rows), rows: rows };
  };
  Studio.prototype.create = async function (x) {
    var name = str(x.name, LIM.name); if (!name) fail("bad_input");
    var r = await this.root();
    var folder = await this.d.mkdir(name, r, { talla: "event" });
    await this.d.share(folder);
    var card = { v: V, name: name, sub: str(x.sub, LIM.sub), date: str(x.date, LIM.date), studio: str(x.studio, LIM.studio), closed: false, group: true, brand: true,
      design: {}, logo: cleanLogo(x.logo || ""), contact: cleanContact(x.contact || {}), created: Date.now(), code: null, shards: [] };
    var pub = await this.d.create("event.json", folder, "application/json", JSON.stringify(card), { talla: "card" });
    await this.d.setApp(folder, { talla: "event", pub: pub });
    return this._event({ id: folder, appProperties: { pub: pub } }, card, {}, []);
  };
  Studio.prototype._editCard = async function (pub, fn) {
    var self = this;
    return this._serial("card:" + pub, async function () {
      var card = await self._card(pub); if (!card) fail("no_event");
      fn(card); card.v = V; card.updated = Date.now();
      await self.d.write(pub, JSON.stringify(card), "application/json");
      return card;
    });
  };
  Studio.prototype.update = async function (ev, x) {
    var self = this, codeHash;
    if ("code" in x) {
      var code = str(x.code, LIM.code);
      var prof = await this.profile(); prof.codes[ev.id] = code;
      await this.saveProfile({ codes: prof.codes });
      if (code) { var salt = rid(12); codeHash = { salt: salt, h: await sha256(salt + ":" + code) }; } else codeHash = null;
    }
    var card = await this._editCard(ev.pub, function (c) {
      if ("name" in x) { var n = str(x.name, LIM.name); if (n) c.name = n; }
      ["sub", "date", "studio"].forEach(function (k) { if (k in x) c[k] = str(x[k], LIM[k]); });
      ["closed", "group", "brand"].forEach(function (k) { if (k in x) c[k] = !!x[k]; });
      if ("design" in x) c.design = cleanDesign(x.design);
      if ("logo" in x) c.logo = cleanLogo(x.logo);
      if ("contact" in x) c.contact = cleanContact(x.contact);
      if ("code" in x) c.code = codeHash;
    });
    if ("name" in x && self.d.rename) await self.d.rename(ev.id, card.name).catch(function () {});
    var out = Object.assign({}, ev); PUBLIC_KEYS.forEach(function (k) { out[k] = card[k]; });
    out.design = card.design || {}; out.closed = !!card.closed; out.group = card.group !== false; out.brand = card.brand !== false;
    if ("code" in x) out.code = str(x.code, LIM.code);
    return out;
  };
  Studio.prototype.remove = async function (ev) { await this.d.trash(ev.id).catch(function (e) { if (e.code !== "notfound") throw e; }); var prof = await this.profile(); delete prof.codes[ev.id]; await this.saveProfile({ codes: prof.codes }); };

  /* this device's current shard for the event (a new one every SHARD_MAX photos) */
  Studio.prototype._shard = async function (ev, forRemoval) {
    var key = "talla:sh:" + ev.id + ":" + this.dev, cur = parse(this.local.get(key) || "", null), self = this;
    var fits = function (id) { return self.cache[id] && (forRemoval || self.cache[id].rows.length < SHARD_MAX); };
    if (cur && !this.cache[cur.id]) {
      try { this.cache[cur.id] = parse(await this.d.read(cur.id, "text"), null); } catch (e) { if (e.code !== "notfound") throw e; }
    }
    if (!(cur && fits(cur.id))) {
      var n = cur ? cur.n + 1 : 1;
      var body = { v: V, dev: this.dev, rows: [], rm: [] };
      var id = await this.d.create("idx-" + this.dev + "-" + n + ".json", ev.id, "application/json", JSON.stringify(body), { talla: "shard" });
      this.cache[id] = body;
      cur = { id: id, n: n, reg: false };
      this.local.set(key, JSON.stringify(cur));
    }
    // make sure the public event card lists this shard (a failed or overwritten registration heals here)
    var uses = (this._uses = this._uses || {});
    uses[cur.id] = (uses[cur.id] || 0) + 1;
    if (!cur.reg || uses[cur.id] % 15 === 0) {
      await this._register(ev, cur.id);
      cur.reg = true; this.local.set(key, JSON.stringify(cur));
    }
    return cur.id;
  };
  Studio.prototype._register = async function (ev, id) {
    for (var i = 0; i < 5; i++) {
      var check = await this._card(ev.pub);
      if (check && check.shards && check.shards.indexOf(id) >= 0) return;
      await this._editCard(ev.pub, function (c) { c.shards = c.shards || []; if (c.shards.indexOf(id) < 0) c.shards.push(id); });
      await new Promise(function (r) { setTimeout(r, 150 + Math.random() * 600); });
    }
    var last = await this._card(ev.pub);
    if (!(last && last.shards && last.shards.indexOf(id) >= 0)) fail("busy");
  };
  Studio.prototype.upload = async function (ev, p) {
    var self = this;
    var meta = (p.faces || []).slice(0, LIM.faces).map(function (f) { return { b: (f.b || []).slice(0, 4).map(function (v) { return Math.round(+v * 10000) / 10000; }), s: +f.s || 0, q: f.q ? 1 : 0 }; });
    var desc = String(p.desc || "");
    if (b64bytes(desc).length !== meta.length * DESC_BYTES) fail("bad_faces");
    // p.f: the photo was already stored on an earlier try; only its index line is missing
    var f = p.f || await this.d.create(str(p.name, 60) || ("talla-" + Date.now() + ".jpg"), ev.id, "image/jpeg", p.blob, { talla: "photo" });
    return this._serial("shard:" + ev.id, async function () {
      var sid; try { sid = await self._shard(ev); } catch (e) { e.f = f; throw e; }
      var s = self.cache[sid];
      var row = { f: f, at: Date.now(), w: +p.w || 0, h: +p.h || 0, m: meta, d: desc };
      s.rows.push(row);
      try { await self.d.write(sid, JSON.stringify(s), "application/json"); }
      catch (e) { s.rows.pop(); e.f = f; throw e; }
      return { f: f, at: row.at };
    });
  };
  Studio.prototype.photos = async function (ev) {
    var card = await this._card(ev.pub); if (!card) fail("no_event");
    var rows = liveRows(await this._shards(card, true));
    return rows.map(function (r) { return { f: r.f, at: r.at, w: r.w, h: r.h, faces: (r.m || []).map(function (m) { return m.b; }) }; });
  };
  Studio.prototype.removePhoto = async function (ev, f) {
    var self = this;
    await this._serial("shard:" + ev.id, async function () {
      var sid = await self._shard(ev, true), s = self.cache[sid];
      if (s.rm.indexOf(f) < 0) s.rm.push(f);
      await self.d.write(sid, JSON.stringify(s), "application/json");
    });
    await this.d.trash(f).catch(function () {});
  };
  Studio.prototype.thumb = function (f, size) { return this.d.thumb(f, size); };
  Studio.prototype.blob = function (f) { return this.d.read(f, "blob"); };

  /* ═════════════ Guest: read-only, matching on the guest's phone ═════════════ */
  function Guest(reader) { this.r = reader; this.card = null; }
  Guest.prototype.event = async function (pub) {
    var card = parse(await this.r.read(pub, "text"), null);
    if (!card || !card.name) fail("no_event");
    this.card = card;
    return { name: card.name, sub: card.sub || "", date: card.date || "", studio: card.studio || "", closed: !!card.closed, group: card.group !== false,
      brand: card.brand !== false, design: card.design || {}, logo: card.logo || "", contact: cleanContact(card.contact || {}), needCode: !!(card.code && card.code.h) };
  };
  Guest.prototype.checkCode = async function (code) {
    var c = this.card && this.card.code;
    if (!c || !c.h) return true;
    return (await sha256(c.salt + ":" + String(code || "").trim())) === c.h;
  };
  Guest.prototype.find = async function (pub, d, code) {
    var self = this;
    await this.event(pub);
    if (this.card.closed) fail("closed");
    if (!(await this.checkCode(code))) fail("bad_code");
    var gb = b64bytes(String(d || "")); if (gb.length !== DESC_BYTES) fail("bad_input");
    var gd = decodeDescs(gb, 1)[0];
    var shards = await Promise.all((this.card.shards || []).map(function (id) {
      return self.r.read(id, "text").then(function (t) { return parse(t, { rows: [], rm: [] }); }, function (e) { if (e.code === "notfound") return { rows: [], rm: [] }; throw e; });
    }));
    var group = this.card.group !== false, photos = [];
    liveRows(shards).forEach(function (r) {
      var m = r.m || []; if (!m.length) return;
      if (!group && m.length > 1) return;
      var ds = decodeDescs(b64bytes(r.d), m.length);
      photos.push({ f: r.f, at: r.at, w: r.w, h: r.h, faces: m.map(function (x, i) { return { b: x.b, s: x.s, q: x.q, d: ds[i] }; }) });
    });
    var res = findGuest(gd, photos);
    return {
      unsure: res.unsure, photos: photos.length, faces: photos.reduce(function (s, x) { return s + x.faces.length; }, 0),
      list: res.list.map(function (m) { return { f: m.p.f, at: m.p.at, w: m.p.w, h: m.p.h, b: m.face.b, x: Math.round(m.dist * 1000) / 1000 }; }),
    };
  };
  Guest.prototype.thumb = function (f, size) { return this.r.thumb(f, size); };
  Guest.prototype.blob = function (f) { return this.r.read(f, "blob"); };

  var api = { Studio: Studio, Guest: Guest, findGuest: findGuest, decodeDescs: decodeDescs, distance: distance, liveRows: liveRows, sha256: sha256, rid: rid, V: V, SHARD_MAX: SHARD_MAX, SURE: SURE, MAYBE: MAYBE };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TallaCloud = api;
})(typeof window !== "undefined" ? window : globalThis);
