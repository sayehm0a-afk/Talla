// تجربة كاملة بعدة "أجهزة" (كل جهاز نافذة jsdom مستقلة بذاكرتها) ضد خادم Apps Script المحاكى.
// محرك الوجوه مستبدل ببصمات حقيقية محسوبة مسبقاً من صور حقيقية (tests/.cache-bbt.json)، والباقي هو كود الموقع نفسه.
const fs = require("fs"), path = require("path");
const { JSDOM, requestInterceptor, VirtualConsole } = require("jsdom");
const { start } = require("../mock/server.js");
const { makeEnv } = require("./gas-sim.cjs");
const CACHE = JSON.parse(fs.readFileSync(path.join(__dirname, ".cache-bbt.json")));
const people = ["amy", "bernadette", "howard", "leonard", "penny", "raj", "sheldon", "stuart"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL:", m); } else console.log("ok  ", m); };

const FACE_STUB = `window.TallaFace = (function(){ const state={phase:"ready",progress:1}; return {
  start: async()=>{}, get state(){return state}, on(f){f(state)},
  encode(list){ const buf=new ArrayBuffer(list.length*256), dv=new DataView(buf); list.forEach((d,k)=>{for(let i=0;i<128;i++)dv.setInt16(k*256+i*2,Math.max(-32767,Math.min(32767,Math.round(d[i]*32767))),true)}); let s="";const u=new Uint8Array(buf);for(let i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s);} }; })();`;
const IMG_STUB = `window.TallaImg = (function(){
  const blobToB64=(b)=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(",")[1]);r.onerror=rej;r.readAsDataURL(b);});
  function b64ToBlob(b64,mime){const s=atob(b64),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return new Blob([u],{type:mime||"image/jpeg"});}
  async function prepare(file){ const a=window.__CACHE[file.name]; if(!a) throw new Error("bad"); await new Promise(r=>setTimeout(r,5)); return {blob:file,w:a.w,h:a.h,faces:a.fs}; }
  async function selfie(file){ const k="selfie:"+file.name.replace(/\\.\\w+$/,""); return {preview:"blob:selfie", async face(){ const s=window.__CACHE[k]; return s?{b:s.b||[0.3,0.3,0.3,0.4],d:s.d,s:1,q:1}:null; }}; }
  return {blobToB64,b64ToBlob,prepare,selfie,loadImg:async()=>{throw new Error("no")},toCanvas:()=>{throw new Error("no")}};
})();`;

const RES = { interceptors: [requestInterceptor((req) => {
  const u = req.url;
  if (u.split("?")[0].endsWith("/js/face.js")) return new Response(FACE_STUB, { headers: { "Content-Type": "text/javascript" } });
  if (u.split("?")[0].endsWith("/js/img.js")) return new Response(IMG_STUB, { headers: { "Content-Type": "text/javascript" } });
  if (/\.(ttf|png|svg|bin)(\?|$)|\/mock\/img\//.test(u)) return new Response("", { status: 204 });
})] };
const errors = [];
async function device(url, storage = {}, name = "") {
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/navigation|Could not load img|Could not load link/i.test(e.message)) errors.push(name + ": " + e.message + " " + String((e.cause && e.cause.stack) || (e.detail && e.detail.stack) || "").split("\n").slice(0,4).join(" | ")); });
  vc.on("error", (e) => errors.push(name + " console.error: " + e));
  const dom = await JSDOM.fromURL(url, {
    runScripts: "dangerously", resources: RES, pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.__CACHE = CACHE;
      for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      w.fetch = (u, o = {}) => {
        const ctl = new AbortController();
        if (o.signal) o.signal.addEventListener("abort", () => ctl.abort());
        return fetch(u, { method: o.method, headers: o.headers, body: o.body, signal: ctl.signal, redirect: "follow" });
      };
      w.URL.createObjectURL = () => "blob:stub"; w.URL.revokeObjectURL = () => {};
      w.scrollTo = () => {};
      Object.defineProperty(w.navigator, "languages", { value: ["ar-SA"] });
    },
  });
  await new Promise((r) => dom.window.addEventListener("load", r));
  const w = dom.window, $ = (id) => w.document.getElementById(id);
  const hidden = (id) => $(id).classList.contains("hidden");
  const until = async (fn, ms = 15000, what = "") => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (fn()) return true; } catch {} await sleep(40); } console.log("  (timeout waiting: " + what + ")"); return false; };
  const setFiles = (id, names) => {
    const files = names.map((n) => new w.File([Buffer.from("jpeg-bytes-of-" + n)], n, { type: "image/jpeg" }));
    Object.defineProperty($(id), "files", { value: files, configurable: true });
    $(id).dispatchEvent(new w.Event("change"));
  };
  const storageDump = () => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; };
  return { dom, w, $, hidden, until, setFiles, storageDump, close: () => w.close() };
}

(async () => {
  const env = makeEnv();
  const srv = await start(0, { run: (a, p) => env.post(a, p), img: (f) => { const x = env.files.get(f); return x && !x.trashed ? x.bytes : null; } });
  const API = srv.url + "/api";
  const all = fs.readdirSync("/home/user/testimg/bbt").sort().filter((f) => !/1\.png$/.test(f));
  const first = all.filter((f) => !/5\.png$/.test(f)), later = all.filter((f) => /5\.png$/.test(f));

  /* ── جوال المصور الأول ── */
  const S1 = await device(srv.url + "/index.html", {}, "studio1");
  ok(!S1.hidden("vConnect") && S1.w.document.documentElement.dir === "rtl", "studio opens on connect screen, Arabic RTL");
  S1.$("cUrl").value = "https://example.com/x"; S1.$("cGo").click();
  await S1.until(() => !S1.hidden("cErr"), 3000, "bad url error");
  ok(/script\.google\.com/.test(S1.$("cErr").textContent), "wrong URL gives a clear Arabic error");
  S1.$("cUrl").value = API; S1.$("cGo").click();
  await S1.until(() => !S1.hidden("cKeyShow"), 8000, "key shown");
  const key = S1.$("cKeyVal").textContent;
  ok(key.length === 24, "first connect claims the server and shows the studio key once");
  S1.$("cKeyOk").click();
  await S1.until(() => !S1.hidden("vEvents") && !S1.hidden("evForm"), 8000, "events");
  ok(!S1.hidden("evEmpty"), "empty state when there are no events");
  S1.$("nName").value = "زفاف محمد ونورة"; S1.$("nSub").value = "١٤ ديسمبر ٢٠٢٦"; S1.$("nStudio").value = "استوديو حسن";
  S1.$("nCreate").click();
  await S1.until(() => !S1.hidden("vEvent") && S1.$("eName").textContent.includes("زفاف"), 8000, "event view");
  ok(/^#\/e\/[a-z0-9]{10}$/.test(S1.w.location.hash), "event created and opened");
  const evId = S1.w.location.hash.split("/")[2];
  const link = S1.$("gLink").textContent;
  ok(link.includes("g.html#" + evId + "."), "guest link shown: " + link.slice(0, 60) + "…");
  ok(S1.$("qrMini").innerHTML.includes("<svg"), "QR preview drawn");

  // رفع الدفعة الأولى
  S1.setFiles("files", first);
  await S1.until(() => /انرفع/.test(S1.$("upTitle").textContent) && !S1.hidden("upDone"), 60000, "upload done");
  ok(S1.$("upTitle").textContent.includes(`${first.length} من ${first.length}`), "upload queue: " + S1.$("upTitle").textContent + " · " + S1.$("upDone").textContent);
  await S1.until(() => S1.$("eStats").textContent.includes(String(first.length)), 5000, "stats");
  ok(S1.$("eStats").textContent.includes(String(first.length)), "stats updated after upload");

  /* ── جوال المصور الثاني (نفس الحساب بالمفتاح) ── */
  const S2 = await device(srv.url + "/index.html", {}, "studio2");
  S2.$("cUrl").value = API; S2.$("cGo").click();
  await S2.until(() => !S2.hidden("cKeyBox"), 8000, "key box");
  ok(!S2.hidden("cKeyBox"), "second phone is asked for the studio key");
  S2.$("cKey").value = "wrongkeywrongkeywrongkey"; S2.$("cGo").click();
  await S2.until(() => !S2.hidden("cErr"), 8000, "bad key");
  ok(/مفتاح/.test(S2.$("cErr").textContent), "wrong key refused with a clear message");
  S2.$("cKey").value = key; S2.$("cGo").click();
  await S2.until(() => S2.$("evList").textContent.includes("زفاف"), 8000, "events on S2");
  ok(S2.$("evList").textContent.includes("زفاف محمد ونورة"), "second phone sees the same event");

  /* ── الضيوف ── */
  const guestUrl = link.replace(/^http:\/\/[^/]+/, srv.url);
  const owner = {}; // file id → اسم الصورة الأصلي
  const rows = env.sheetsById.get(env.props.get("DATA")).getSheetByName("p_" + evId)._rows.slice(1);
  rows.forEach((r) => { owner[r[0]] = env.files.get(r[0]).name; });
  const refresh = () => env.sheetsById.get(env.props.get("DATA")).getSheetByName("p_" + evId)._rows.slice(1).forEach((r) => { owner[r[0]] = env.files.get(r[0]).name; });
  async function guest(p, storage, opts = {}) {
    const G = await device(guestUrl, storage, "guest-" + p);
    await G.until(() => G.$("gName").textContent.includes("زفاف"), 8000, "guest header");
    return G;
  }
  const shownNames = (G) => {
    const ids = [];
    const best = G.$("bestImg").getAttribute("src") || "";
    if (!G.hidden("best")) ids.push(decodeURIComponent(best.split("/mock/img/")[1].split("?")[0]));
    G.$("grid").querySelectorAll("img").forEach((i) => ids.push(decodeURIComponent(i.getAttribute("src").split("/mock/img/")[1].split("?")[0])));
    return ids.map((f) => owner[f]);
  };
  let wrong = 0; const stores = {};
  for (const p of people) {
    const G = await guest(p, {});
    if (p === "amy") {
      ok(!G.hidden("sConsent") && G.$("agreeBtn").disabled, "guest sees consent first; button disabled until agreed");
      ok(G.$("gBy").textContent.includes("استوديو حسن"), "guest header shows the studio name");
    }
    G.$("agree").checked = true; G.$("agree").dispatchEvent(new G.w.Event("change")); G.$("agreeBtn").click();
    await G.until(() => !G.hidden("sSelfie"), 3000, "selfie");
    G.setFiles("pickCam", [p + ".jpg"]);
    await G.until(() => !G.hidden("sResults"), 15000, "results " + p);
    const names = shownNames(G).filter((n) => !/^bbt/.test(n));
    const w = names.filter((n) => !n.startsWith(p)); wrong += w.length;
    console.log("     " + p.padEnd(11) + (G.$("resTitle").textContent) + " → " + shownNames(G).join(" ") + (w.length ? "  WRONG " + w : ""));
    stores[p] = G.storageDump();
    if (p === "amy") {
      const saved = JSON.parse(stores.amy["talla:g:" + evId]);
      ok(saved.d && saved.d.length === 344 && saved.gid, "face signature kept on the guest's own phone only");
      ok(!G.hidden("saveBar") && /حفظ الكل/.test(G.$("saveAll").textContent), "save-all button shown: " + G.$("saveAll").textContent);
      G.$("saveAll").click();
      await G.until(() => !G.$("saveAll").disabled, 15000, "save all");
      ok(/حفظ الكل/.test(G.$("saveAll").textContent) && G.hidden("gErr"), "save-all fetched every photo (downloads on phones without share sheet)");
    }
    G.close();
  }
  ok(wrong === 0, "no guest saw someone else's individual photo");
  const sheetGuests = env.sheetsById.get(env.props.get("DATA")).getSheetByName("guests")._rows.length - 1;
  ok(sheetGuests === 8, "8 guests recorded (no selfies, no faces stored server-side)");
  ok(!JSON.stringify(env.sheetsById.get(env.props.get("DATA")).getSheetByName("guests")._rows).includes(JSON.parse(stores.amy["talla:g:" + evId]).d.slice(0, 40)), "guest face signature not stored on the server");

  /* ── المصور يرفع صور جديدة، والضيف يرجع بدون سيلفي ── */
  S1.setFiles("files", later);
  await S1.until(() => S1.$("upTitle").textContent.includes(`${later.length} من ${later.length}`) && !S1.hidden("upDone"), 60000, "later upload");
  refresh();
  const A2 = await guest("amy", stores.amy);
  await A2.until(() => !A2.hidden("sResults"), 15000, "return results");
  ok(A2.hidden("sConsent") && !A2.hidden("sResults"), "returning guest goes straight to their photos (no new selfie)");
  ok(!A2.hidden("resNew") && /جديدة/.test(A2.$("resNew").textContent), "new photos since last visit flagged: " + A2.$("resNew").textContent);
  ok(shownNames(A2).includes("amy5.jpg"), "the photo uploaded later appears for the guest");
  // نسيان البصمة
  A2.$("forget").click(); await sleep(50); A2.$("confirmYes").click();
  await A2.until(() => !A2.hidden("sConsent"), 3000, "forget");
  ok(!A2.w.localStorage.getItem("talla:g:" + evId), "forget removes the signature from the phone");
  A2.close();

  /* ── المصور يحذف صورة ── */
  S1.w.document.querySelector('#evTabs button[data-t="photos"]').click();
  await S1.until(() => S1.$("photoGrid").querySelectorAll(".ph").length === all.length, 8000, "photo grid");
  ok(S1.$("photoGrid").querySelectorAll(".ph").length === all.length, `photos tab lists all ${all.length} photos with face badges`);
  S1.$("photoGrid").querySelector(".ph").click();
  ok(!S1.hidden("lb") && S1.$("lbBoxes").children.length > 0, "photographer lightbox shows face boxes");
  S1.$("lbDelete").click(); await sleep(30); S1.$("confirmYes").click();
  await S1.until(() => S1.$("photoGrid").querySelectorAll(".ph").length === all.length - 1, 8000, "delete");
  ok(S1.$("photoGrid").querySelectorAll(".ph").length === all.length - 1, "delete removes the photo");

  /* ── مصمم الباركود ── */
  S1.w.document.querySelector('#evTabs button[data-t="design"]').click();
  await S1.until(() => S1.$("swatches").children.length === 5, 3000, "swatches");
  ok(S1.$("swatches").children.length === 5 && S1.$("preview").innerHTML.includes("<svg"), "QR designer: 5 templates and live preview");
  S1.$("swatches").querySelector('[data-id="noir"]').click();
  for (const f of ["table", "rollup", "screen", "poster"]) { S1.$("formats").querySelector(`[data-id="${f}"]`).click(); if (!S1.$("preview").innerHTML.includes("<svg")) ok(false, "format " + f); }
  await sleep(1200);
  ok(env.post("events", { key }).r.events[0].design.template === "noir", "design choice saved to the event (all 4 print/screen sizes render)");

  /* ── الإعدادات: رمز دخول ── */
  S1.w.document.querySelector('#evTabs button[data-t="settings"]').click();
  S1.$("sCode").value = "2468"; S1.$("sSave").click();
  await S1.until(() => S1.$("sStatus").textContent.length > 0, 5000, "settings saved");
  ok(env.post("events", { key }).r.events[0].code === "2468", "access code saved");
  const G3 = await guest("raj", {});
  ok(!G3.hidden("codeBox"), "guest asked for the access code");
  G3.$("gCode").value = "1111"; G3.$("agree").checked = true; G3.$("agree").dispatchEvent(new G3.w.Event("change")); G3.$("agreeBtn").click();
  G3.setFiles("pickCam", ["raj.jpg"]);
  await G3.until(() => !G3.hidden("gErr") && !G3.hidden("sConsent"), 8000, "bad code");
  ok(/رمز الدخول غير صحيح/.test(G3.$("gErr").textContent), "wrong code gives a clear message");
  G3.$("gCode").value = "2468"; G3.$("agreeBtn").click(); G3.setFiles("pickCam", ["raj.jpg"]);
  await G3.until(() => !G3.hidden("sResults"), 8000, "code ok");
  ok(!G3.hidden("sResults"), "right code lets the guest in");
  G3.close();

  /* ── إقفال المناسبة ── */
  S1.$("sClosed").checked = true; S1.$("sSave").click(); await sleep(400);
  const G4 = await guest("penny", {});
  await G4.until(() => !G4.hidden("gErr"), 5000, "closed");
  ok(/مقفلة/.test(G4.$("gErr").textContent) && G4.hidden("sConsent"), "closed event shows a clear closed message");
  G4.close();

  /* ── رابط ناقص ── */
  const G5 = await device(srv.url + "/g.html", {}, "badlink");
  ok(/الرابط ناقص/.test(G5.$("gErr").textContent), "broken link gives a clear message");
  G5.close();

  /* ── الإنجليزي ── */
  S1.$("langBtn").click();
  ok(S1.w.document.documentElement.dir === "ltr" && /Settings/.test(S1.w.document.body.textContent), "studio switches to English LTR");
  S1.close(); S2.close();

  /* ── ضغط على الخادم: كل ثالث طلب "مشغول" ── */
  const env2 = makeEnv();
  const srv2 = await start(0, { failEvery: 3, run: (a, p) => env2.post(a, p) });
  const S3 = await device(srv2.url + "/index.html", {}, "busy-studio");
  S3.$("cUrl").value = srv2.url + "/api"; S3.$("cGo").click();
  await S3.until(() => !S3.hidden("cKeyShow"), 20000, "busy claim"); S3.$("cKeyOk").click();
  await S3.until(() => !S3.hidden("evForm"), 20000, "busy events");
  S3.$("nName").value = "حفل ضغط"; S3.$("nCreate").click();
  await S3.until(() => S3.$("eName").textContent.includes("ضغط"), 20000, "busy create");
  S3.setFiles("files", first.slice(0, 8));
  await S3.until(() => S3.$("upTitle").textContent.includes("8 من 8") && !S3.hidden("upDone"), 90000, "busy upload");
  ok(S3.$("upTitle").textContent.includes("8 من 8"), "with Google busy on every 3rd request, retries still upload everything: " + S3.$("upTitle").textContent);
  S3.close();

  ok(errors.length === 0, "no script errors in any page" + (errors.length ? ":\n   " + errors.slice(0, 8).join("\n   ") : ""));
  srv.srv.close(); srv2.srv.close();
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
