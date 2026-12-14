// Data layer test: the photographer's Drive (simulated, with slow and failing calls), 2 phones uploading
// at the same time, guests matching on their own phones through the public reader only.
const C = require("../js/cloud.js"), { MockDrive } = require("../js/mockdrive.js");
const CACHE = require("./.cache-bbt.json");
const enc = (list) => { const b = Buffer.alloc(list.length * 256); list.forEach((d, k) => { for (let i = 0; i < 128; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(d[i] * 32767))), k * 256 + i * 2); }); return b.toString("base64"); };
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL:", m); } else console.log("ok  ", m); };
const people = ["amy", "bernadette", "howard", "leonard", "penny", "raj", "sheldon", "stuart"];
const retry = async (fn) => { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i > 8 || !["net", "busy"].includes(e.code)) throw e; } } };
(async () => {
  const drive = new MockDrive({ latency: 4, flaky: 0.04 });
  const P1 = new C.Studio(drive, { device: "aaa111" }), P2 = new C.Studio(drive, { device: "bbb222" });
  const prof = await retry(() => P1.saveProfile({ studio: "استوديو الضوء", lang: "ar", onboarded: true }));
  ok(prof.studio === "استوديو الضوء", "profile saved in the photographer's Drive");
  const ev = await retry(() => P1.create({ name: "زفاف محمد ونورة", sub: "قاعة الريم", date: "2026-12-24", studio: "استوديو الضوء" }));
  ok(ev.pub && ev.id, "event created (shared folder + public card)");
  const list2 = await retry(() => P2.events());
  ok(list2.length === 1 && list2[0].name === ev.name, "second phone signed in to the same account sees the event");
  const all = Object.keys(CACHE).filter((k) => !k.startsWith("selfie:") && !/1\.png$/.test(k)).sort();
  const half = Math.ceil(all.length / 2);
  // >SHARD_MAX photos on one phone to cross a shard boundary
  const extra = []; for (let i = 0; i < 70; i++) extra.push("bbt" + (1 + (i % 5)) + ".jpg");
  const up = (S, e, names) => (async () => { for (const n of names) { const a = CACHE[n]; let f = null; await retry(() => S.upload(e, { f, blob: new Blob(["x" + n]), name: n, w: a.w, h: a.h, faces: a.fs, desc: enc(a.fs.map((f) => f.d)) }).catch((er) => { if (er.f) f = er.f; throw er; })); } })();
  const t0 = Date.now();
  await Promise.all([up(P1, ev, all.slice(0, half)), up(P2, list2[0], all.slice(half)), up(P1, ev, [])]);
  const ph = await retry(() => P1.photos(ev));
  const stored = [...drive.files.values()].filter((x) => x.app.talla === "photo" && !x.trashed).length;
  ok(stored === all.length, `no duplicate photo files after network retries (${stored})`);
  ok(ph.length === all.length, `both phones' uploads are all indexed (${ph.length}/${all.length}) in ${Date.now() - t0}ms`);
  // guest: only the public reader
  const reader = drive.reader();
  const G = new C.Guest(reader);
  ok(!!(await retry(() => G.event(ev.pub))).name, "guest opens the event card without any account");
  let rootReadable = true; try { await retry(async () => reader.read(await P1.root(), "text")); } catch (e) { rootReadable = false; }
  let profReadable = true; try { await retry(() => reader.read(P1._pf, "text")); } catch (e) { profReadable = false; }
  ok(!rootReadable && !profReadable, "guests can't open the photographer's private profile");
  let wrong = 0, found = 0;
  for (const p of people) {
    const s = CACHE["selfie:" + p]; if (!s) continue;
    const r = await retry(() => G.find(ev.pub, enc([s.d])));
    const names = r.list.map((x) => ph.find((y) => y.f === x.f)).map((x) => x && all[ph.length - 1 - ph.indexOf(x)]);
    const solo = r.list.filter((x) => { const row = ph.find((y) => y.f === x.f); return row && row.faces.length === 1; });
    // a solo photo belongs to the person in its file name
    for (const x of solo) { const n = nameOf(x.f); if (n && !n.startsWith(p)) wrong++; }
    if (r.list.length) found++;
  }
  function nameOf(f) { return fileNames.get(f); }
  ok(found >= 6, `guests found their photos (${found}/${people.length})`);
  ok(wrong === 0, "no guest saw someone else's solo photo");
  // shard rollover
  await up(P1, ev, extra);
  const ph2 = await retry(() => P2.photos(list2[0]));
  ok(ph2.length === all.length + extra.length, `after ${extra.length} more photos on one phone (new index file every ${C.SHARD_MAX}) all are visible: ${ph2.length}`);
  // remove a photo from the other phone
  const victim = ph2[0].f;
  await retry(() => P2.removePhoto(list2[0], victim));
  const ph3 = await retry(() => P1.photos(ev));
  ok(!ph3.some((x) => x.f === victim) && ph3.length === ph2.length - 1, "photo removed by the second phone disappears everywhere");
  let gone = false; try { await retry(() => reader.read(victim, "blob")); } catch (e) { gone = e.code === "notfound"; }
  ok(gone, "removed photo can no longer be opened by guests");
  // access code + closing
  const ev2 = await retry(() => P1.update(ev, { code: "2412" }));
  ok(ev2.code === "2412" && (await retry(() => G.event(ev.pub))).needCode, "access code set (guests asked for it)");
  let e1 = ""; try { await retry(() => G.find(ev.pub, enc([CACHE["selfie:amy"].d]), "1111")); } catch (e) { e1 = e.code; }
  ok(e1 === "bad_code", "wrong code refused");
  ok((await retry(() => G.find(ev.pub, enc([CACHE["selfie:amy"].d]), "2412"))).list.length > 0, "right code works");
  const card = await retry(() => reader.read(ev.pub, "text"));
  ok(!card.includes("2412"), "the code itself is never in the public card");
  const evs = await retry(() => P2.events());
  ok(evs[0].code === "2412", "the photographer sees the code on any phone (kept in the private profile)");
  await retry(() => P1.update(ev2, { closed: true }));
  let e2 = ""; try { await retry(() => G.find(ev.pub, enc([CACHE["selfie:amy"].d]), "2412")); } catch (e) { e2 = e.code; }
  ok(e2 === "closed", "closed event refuses searches");
  await retry(() => P1.update(ev2, { closed: false, group: false, design: { template: "noir", title: "x".repeat(500), evil: 1 }, name: "زفاف محمد ونورة ✨" }));
  const c2 = JSON.parse(await retry(() => reader.read(ev.pub, "text")));
  ok(c2.design.title.length === 120 && !("evil" in c2.design) && c2.group === false, "design fields whitelisted and limited");
  const solo = await retry(() => G.find(ev.pub, enc([CACHE["selfie:penny"].d]), "2412"));
  ok(solo.list.every((x) => { const row = ph3.find((y) => y.f === x.f); return !row || row.faces.length === 1; }), "group photos hidden when the photographer turns them off");
  let big = ""; try { await retry(() => P1.update(ev2, { logo: "data:image/png;base64," + "A".repeat(70000) })); } catch (e) { big = e.code; }
  ok(big === "logo_big", "oversized logo refused");
  await retry(() => P1.remove(ev2));
  ok((await retry(() => P1.events())).length === 0, "event deleted");
  let e3 = ""; try { await retry(() => G.event(ev.pub)); } catch (e) { e3 = e.code; }
  ok(e3 === "notfound" || e3 === "no_event", "deleted event no longer opens for guests");
  const photosStored = [...drive.files.values()].filter((x) => x.app.talla === "photo" && !x.trashed).length;
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
const fileNames = new Map();
const origCreate = MockDrive.prototype.create;
MockDrive.prototype.create = async function (name, parent, mime, body, app) { const id = await origCreate.call(this, name, parent, mime, body, app); if (app && app.talla === "photo") fileNames.set(id, name); return id; };
