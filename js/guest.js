/* طلّة — the guest page: consent → selfie → only your photos → save all to your phone.
   The face fingerprint is made and kept on the guest's phone only. Matching happens here too. */
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const F = window.TallaFace, IM = window.TallaImg, B = window.TallaBackend, I = window.TallaIcons;
const REFRESH_MS = 60000;
const link = B.parseGuest(location.hash);
const G = link ? B.guest(link) : null;
const pub = link ? link.pub : "";
const KEY = "talla:g:" + pub;
let me = store.json(KEY) || null; // { d, seenAt, code, lastAt }
let ev = null, res = null, screen = "", busy = false, timer = null, WM = { ar: "", en: "" };

/* ───── shell ───── */
const root = $("app");
root.innerHTML = `
  <div class="g-top"><span class="wm" id="wm"></span><button class="textbtn" id="langBtn"></button></div>
  <header class="g-hero">
    <img class="ev-logo hidden" id="gLogo" alt="">
    <h1 class="disp" id="gName"><span class="spin lg"></span></h1>
    <div class="sub" id="gSub"></div>
    <div class="by" id="gBy"></div>
    <span class="rule">${I.rule}</span>
  </header>
  <main>
    <div id="gErr" class="msg err hidden mt16" role="alert"></div>
    <div class="center hidden mt12" id="retryBox"><button class="btn btn-line btn-sm" id="retryBtn"></button></div>
    <section id="sConsent" class="card g-card hidden">
      <h2 class="disp" id="cT"></h2><p class="muted mt8" id="cP"></p>
      <label class="field hidden" id="codeBox"><span id="codeL"></span><input class="input" id="gCode" type="text" inputmode="numeric" autocomplete="off"></label>
      <label class="check"><input type="checkbox" id="agree"><span id="agreeL"></span></label>
      <button class="btn btn-gold btn-lg btn-block mt20" id="agreeBtn" disabled></button>
    </section>
    <section id="sSelfie" class="card g-card center hidden">
      <div class="frame" id="frame"><span class="sil">${I.user}</span><img id="shot" class="hidden" alt=""></div>
      <h2 class="disp" id="sT"></h2>
      <p class="muted small mt8" id="sTips"></p>
      <p class="mt12 hidden" id="selfieStatus" aria-live="polite"></p>
      <div id="selfieBtns" class="mt16">
        <label class="btn btn-gold btn-lg btn-block">${I.camera.replace("<svg", '<svg class="ic"')}<span id="takeL"></span><input type="file" accept="image/*" capture="user" id="pickCam" class="vh"></label>
        <label class="btn btn-glass btn-block mt8"><span id="libL"></span><input type="file" accept="image/*" id="pickLib" class="vh"></label>
      </div>
      <div class="engine" data-engine></div>
    </section>
    <section id="sSearching" class="center hidden">
      <div class="frame scan mt24" id="frame2"><span class="sil">${I.user}</span><img id="shot2" class="hidden" alt=""></div>
      <p class="muted" id="searchingL"></p>
    </section>
    <section id="sResults" class="hidden">
      <div class="res-head"><h2 class="disp" id="resTitle"></h2><span class="new hidden" id="resNew"></span>
        <p class="muted small mt8 hidden" id="resMaybe"></p><p class="hint" id="resCount"></p></div>
      <div class="empty hidden" id="emptyBox"><div class="art">${I.images}</div><p id="noneSub"></p></div>
      <button class="best hidden" id="best"><img id="bestImg" alt="" referrerpolicy="no-referrer"><span class="pill" id="bestL"></span><span class="new-dot hidden" id="bestNew"></span></button>
      <div class="g-grid" id="grid"></div>
      <div class="row wrap mt20" style="justify-content:center">
        <button class="btn btn-glass btn-sm" id="refreshBtn"></button>
        <button class="btn btn-glass btn-sm" id="newSelfie"></button>
      </div>
    </section>
    <div class="center mt24"><button class="textbtn hidden" id="forget"></button></div>
    <section class="studio-card hidden" id="stCard"><span class="st-by" id="stBy"></span><img class="st-logo hidden" id="stLogo" alt=""><h3 class="disp" id="stName"></h3><div class="st-links" id="stLinks"></div><a class="st-addr hidden" id="stAddr" target="_blank" rel="noopener"></a></section>
    <footer class="g-foot hidden" id="tallaFoot"><span id="byL"></span><span class="wm" id="wmFoot"></span><a class="g-pv" id="pvL" href="privacy.html" target="_blank" rel="noopener"></a></footer>
  </main>
  <div class="savebar hidden" id="saveBar"><div class="inner"><button class="btn btn-gold btn-lg btn-block" id="saveAll"></button><p class="hint" id="saveHint"></p></div></div>
  <div class="lb hidden" id="lb" role="dialog" aria-modal="true">
    <div class="lb-top"><button class="iconbtn" id="lbClose">✕</button><span></span></div>
    <div class="lb-stage"><div class="lb-fig"><img id="lbImg" alt="" referrerpolicy="no-referrer"></div></div>
    <div class="lb-bot"><span></span><button class="btn btn-gold" id="lbSave"></button></div>
  </div>`;

/* ───── helpers ───── */
let retryFn = null;
function err(msg, retry) {
  $("gErr").textContent = msg || ""; $("gErr").classList.toggle("hidden", !msg);
  $("retryBox").classList.toggle("hidden", !retry); retryFn = retry || null;
}
$("retryBtn").onclick = () => { const f = retryFn; err(""); f && f(); };
let toastT = null;
function toast(msg) {
  let el = $("toast"); if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = msg; el.classList.remove("hidden"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add("hidden"), 3200);
}
function ask(msg) {
  return new Promise((r) => {
    const d = document.createElement("div");
    d.innerHTML = `<div class="scrim"></div><div class="dialog"><div class="box"><p>${esc(msg)}</p><div class="row"><button class="btn btn-glass btn-sm" data-n>${esc(t("cancel"))}</button><button class="btn btn-danger btn-sm" data-y>${esc(t("yes"))}</button></div></div></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); r(v); };
    d.querySelector("[data-y]").onclick = () => done(true); d.querySelector("[data-n]").onclick = () => done(false); d.querySelector(".scrim").onclick = () => done(false);
  });
}
function save() { if (me) store.set(KEY, JSON.stringify(me)); }
function show(id) {
  screen = id;
  for (const s of ["sConsent", "sSelfie", "sSearching", "sResults"]) $(s).classList.toggle("hidden", s !== id);
  const bar = id === "sResults" && res && res.list.length;
  $("saveBar").classList.toggle("hidden", !bar); document.body.classList.toggle("has-savebar", !!bar);
  $("forget").classList.toggle("hidden", !(me && me.d) || id === "sSearching");
}
function paintEngine() {
  const st = F.state;
  document.querySelectorAll("[data-engine]").forEach((el) => {
    if (st.phase === "loading") el.innerHTML = `<p>${esc(t("eng_loading", { p: Math.round(st.progress * 100) }))}</p><div class="progress"><i style="width:${(st.progress * 100).toFixed(1)}%"></i></div>`;
    else if (st.phase === "error") { el.innerHTML = `<p>${esc(t("eng_error"))}</p><button class="btn btn-sm btn-line mt8" data-retry>${esc(t("retry"))}</button>`; el.querySelector("[data-retry]").onclick = () => F.start().catch(() => {}); }
    else el.innerHTML = "";
  });
}
F.on(paintEngine);
const thumb = (f, s) => G.thumb(f, s);
async function imgFallback(img, f) {
  if (img.dataset.fb) return; img.dataset.fb = "1";
  try { img.src = URL.createObjectURL(await blobOf(f)); } catch { img.classList.add("broken"); img.alt = t("g_failLoad"); }
}
const blobs = new Map();
async function blobOf(f) {
  if (blobs.has(f)) return blobs.get(f);
  let last;
  for (let i = 0; i < 3; i++) { try { const bl = await G.blob(f); blobs.set(f, bl); return bl; } catch (e) { last = e; await new Promise((r) => setTimeout(r, 600 * (i + 1))); } }
  throw last;
}

/* ───── texts ───── */
function texts() {
  const L = tallaLang.current;
  $("wm").innerHTML = L === "en" ? WM.en : WM.ar; $("wmFoot").innerHTML = L === "en" ? WM.en : WM.ar;
  $("langBtn").textContent = t("a_lang"); $("retryBtn").textContent = t("retry");
  $("cT").textContent = t("g_consentTitle"); $("cP").textContent = t("g_consentText");
  $("codeL").textContent = t("g_code"); $("gCode").placeholder = t("g_codePh");
  $("agreeL").textContent = t("g_confirm"); $("agreeBtn").textContent = t("g_agree");
  $("sT").textContent = t("g_selfieTitle"); $("sTips").textContent = t("g_tips");
  $("takeL").textContent = t("g_take"); $("libL").textContent = t("g_library");
  $("searchingL").textContent = t("g_searching");
  $("noneSub").textContent = t("g_noneSub"); $("bestL").textContent = t("g_best"); $("bestNew").textContent = t("g_newBadge");
  $("refreshBtn").textContent = t("g_refresh"); $("newSelfie").textContent = t("g_newSelfie");
  $("forget").textContent = t("g_forget"); $("byL").textContent = t("g_poweredBy"); $("pvL").textContent = t("privacy");
  $("lbClose").setAttribute("aria-label", t("close"));
  header(); paintEngine();
  if (screen === "sResults") render(false);
}
function header() {
  document.title = ev ? `${(ev.design && ev.design.title) || ev.name} · طلّة` : "طلّة · Talla";
  if (!ev) return;
  const d = ev.design || {};
  $("gName").textContent = d.title || ev.name;
  $("gSub").textContent = d.subtitle ? d.subtitle : ev.sub || "";
  $("gBy").textContent = ev.studio ? t("g_photographedBy", { name: ev.studio }) : "";
  $("gLogo").classList.toggle("hidden", !ev.logo); if (ev.logo) $("gLogo").src = ev.logo;
  $("tallaFoot").classList.toggle("hidden", ev.brand === false);
  studioCard();
}
/* the photographer's card: name, logo and one tap to their accounts */
const intl = (n) => { n = String(n || "").replace(/[^0-9+]/g, ""); if (n.startsWith("+")) return n.slice(1); if (n.startsWith("00")) return n.slice(2); if (/^05\d{8}$/.test(n)) return "966" + n.slice(1); return n; };
const LINKS = {
  instagram: (v) => "https://instagram.com/" + encodeURIComponent(v),
  snapchat: (v) => "https://www.snapchat.com/add/" + encodeURIComponent(v),
  tiktok: (v) => "https://www.tiktok.com/@" + encodeURIComponent(v),
  x: (v) => "https://x.com/" + encodeURIComponent(v),
  whatsapp: (v) => "https://wa.me/" + intl(v),
  phone: (v) => "tel:" + String(v).replace(/[^0-9+]/g, ""),
  email: (v) => "mailto:" + encodeURIComponent(v).replace(/%40/g, "@"),
  website: (v) => "https://" + String(v).replace(/^https?:\/\//i, ""),
};
function studioCard() {
  const c = (ev && ev.design && ev.design.contact === false) ? {} : (ev && ev.contact) || {};
  const keys = Object.keys(LINKS).filter((k) => c[k]);
  const show = !!(ev && (ev.studio || keys.length || c.address));
  $("stCard").classList.toggle("hidden", !show);
  if (!show) return;
  $("stBy").textContent = t("g_contactBy");
  $("stName").textContent = ev.studio || "";
  $("stLogo").classList.toggle("hidden", !ev.logo); if (ev.logo) $("stLogo").src = ev.logo;
  $("stLinks").innerHTML = keys.map((k) => `<a class="st-l" href="${esc(LINKS[k](c[k]))}" target="_blank" rel="noopener" aria-label="${esc(t("c_" + k))}" title="${esc(t("c_" + k))}">${I["c_" + k]}</a>`).join("");
  $("stAddr").classList.toggle("hidden", !c.address);
  if (c.address) { $("stAddr").innerHTML = `${I.c_address}<span>${esc(c.address)}</span>`; $("stAddr").href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.address); }
}
$("langBtn").onclick = () => { tallaLang.toggle(); texts(); };

/* ───── start ───── */
async function boot() {
  if (!G) { $("gName").textContent = "طلّة · Talla"; return err(t("g_badLink")); }
  try { ev = await G.event(pub); }
  catch (e) {
    $("gName").textContent = "طلّة · Talla";
    if (link.demo && (e.code === "notfound" || e.code === "no_event")) return err(t("g_demoOnly"));
    return err(errText(e), ["net", "network", "timeout", "busy", "drive"].includes(e.code) ? boot : null);
  }
  header();
  if (ev.closed) return err(t("g_closed"));
  if (me && me.d) return search(true);
  consent();
}
function consent(msg) {
  err(msg || "");
  $("codeBox").classList.toggle("hidden", !ev.needCode);
  $("agreeBtn").disabled = !$("agree").checked;
  show("sConsent");
  F.start().catch(() => {}); // warm the engine while they read
}
$("agree").onchange = () => { $("agreeBtn").disabled = !$("agree").checked; };
$("agreeBtn").onclick = async () => {
  err("");
  if (ev.needCode) {
    const c = $("gCode").value.trim();
    if (!c || !(await G.checkCode(c))) { $("gCode").focus(); return err(t("g_codeWrong")); }
  }
  selfieUi("idle"); show("sSelfie"); scrollTo(0, 0);
};

/* ───── selfie ───── */
let shotUrl = null;
function selfieUi(st, text) {
  const working = st === "work";
  $("frame").classList.toggle("scan", working);
  $("selfieBtns").classList.toggle("hidden", working);
  $("selfieStatus").classList.toggle("hidden", !text);
  $("selfieStatus").textContent = text || "";
  if (st === "idle") $("shot").classList.add("hidden");
}
async function onSelfie(e) {
  const file = e.target.files[0]; e.target.value = ""; if (!file) return;
  err(""); selfieUi("work", t("g_reading"));
  let s;
  try { s = await IM.selfie(file); } catch { selfieUi("idle"); return err(t("g_badImage")); }
  if (shotUrl) URL.revokeObjectURL(shotUrl);
  shotUrl = s.preview;
  for (const id of ["shot", "shot2"]) { $(id).src = shotUrl; $(id).style.objectPosition = ""; $(id).classList.remove("hidden"); }
  selfieUi("work", t("g_looking"));
  let face;
  try { face = await s.face(); } catch { selfieUi("idle"); return; } // the engine shows its own error
  if (!face) { selfieUi("idle"); return err(t("g_noFace")); }
  const cx = (face.b[0] + face.b[2] / 2) * 100, cy = (face.b[1] + face.b[3] / 2) * 100;
  for (const id of ["shot", "shot2"]) $(id).style.objectPosition = `${cx.toFixed(1)}% ${cy.toFixed(1)}%`;
  me = { d: F.encode([face.d]), seenAt: (me && me.seenAt) || 0, code: $("gCode").value.trim() };
  save();
  selfieUi("idle"); $("shot").classList.remove("hidden");
  search(false);
}
$("pickCam").onchange = onSelfie;
$("pickLib").onchange = onSelfie;

/* ───── search (on this phone) ───── */
async function search(quietReturn, auto) {
  if (busy) return; busy = true;
  if (!auto) { err(""); show("sSearching"); }
  try {
    const r = await G.find(pub, me.d, me.code || "");
    const prevSeen = me.seenAt || 0, prevIds = new Set(res ? res.list.map((x) => x.f) : []);
    res = r; res.prevSeen = prevSeen;
    if (auto) {
      const fresh = r.list.filter((x) => !prevIds.has(x.f));
      if (fresh.length) { toast(t("g_newToast", fresh.length)); render(); }
      else if (screen === "sResults") render(false);
    } else render();
  } catch (e) {
    busy = false;
    if (auto) return schedule();
    if (e.code === "bad_code") { if (me) { me.code = ""; save(); } return consent(t("g_codeWrong")); }
    if (e.code === "closed") { show(""); return err(t("g_closed")); }
    if (e.code === "bad_input") { store.del(KEY); me = null; return consent(); }
    if (res) { render(false); err(errText(e)); }
    else if (quietReturn) { show(""); err(errText(e), () => search(true)); }
    else { selfieUi("idle"); show("sSelfie"); err(errText(e), () => search(false)); }
    return;
  }
  busy = false;
  schedule();
}
function schedule() {
  clearTimeout(timer);
  if (document.visibilityState === "visible" && me && me.d && ev && !ev.closed) timer = setTimeout(() => search(false, true), REFRESH_MS);
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return clearTimeout(timer);
  if (me && me.d && screen === "sResults" && Date.now() - (me.lastAt || 0) > 20000) search(false, true); else schedule();
});

/* ───── results ───── */
let saved = null;
function render(markSeen = true) {
  const list = res.list, n = list.length, seen = res.prevSeen || 0;
  const isNew = (x) => seen && x.at > seen;
  const fresh = list.filter(isNew);
  $("resTitle").textContent = !n ? t("g_none") : res.unsure ? t("g_maybe") : t("g_found", n);
  $("resMaybe").classList.toggle("hidden", !(n && res.unsure)); $("resMaybe").textContent = t("g_maybeSub");
  $("resNew").classList.toggle("hidden", !fresh.length);
  if (fresh.length) $("resNew").textContent = t("g_new", fresh.length);
  $("resCount").textContent = res.photos ? t("g_searched", { a: res.photos, b: res.faces }) : "";
  $("emptyBox").classList.toggle("hidden", !!n);
  $("best").classList.toggle("hidden", !n);
  if (n) {
    const top = list[0], bi = $("bestImg");
    if (bi.dataset.f !== top.f) { bi.dataset.f = top.f; delete bi.dataset.fb; bi.src = thumb(top.f, 1200); }
    bi.onerror = () => imgFallback(bi, top.f);
    $("best").onclick = () => openLb(top);
    $("bestNew").classList.toggle("hidden", !isNew(top));
  }
  $("grid").innerHTML = list.slice(1).map((x, i) => `<button class="ph" data-i="${i + 1}"><img loading="lazy" src="${esc(thumb(x.f, 600))}" alt="" referrerpolicy="no-referrer">${isNew(x) ? `<span class="new-dot">${esc(t("g_newBadge"))}</span>` : ""}</button>`).join("");
  $("grid").querySelectorAll(".ph").forEach((el) => {
    const x = list[+el.dataset.i], img = el.querySelector("img");
    img.onerror = () => imgFallback(img, x.f);
    el.onclick = () => openLb(x);
  });
  if (saved && saved.ids !== list.map((x) => x.f).join()) saved = null;
  saveUi();
  show("sResults");
  me.lastAt = Date.now();
  if (markSeen) me.seenAt = Math.max(me.seenAt || 0, ...list.map((x) => x.at), 0) || Date.now();
  save();
}
$("refreshBtn").onclick = () => search(false);
$("newSelfie").onclick = () => { err(""); $("gCode").value = (me && me.code) || ""; selfieUi("idle"); show("sSelfie"); F.start().catch(() => {}); scrollTo(0, 0); };
$("forget").onclick = async () => {
  if (!(await ask(t("g_forgetConfirm")))) return;
  store.del(KEY); me = null; res = null; saved = null; clearTimeout(timer);
  $("agree").checked = false; scrollTo(0, 0); consent();
};

/* ───── save to the phone ───── */
const canShareFiles = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/jpeg" })], "t.jpg", { type: "image/jpeg" })] })); } catch { return false; } };
const fileName = (i) => `talla-${String(i + 1).padStart(2, "0")}.jpg`;
function saveUi() {
  const n = res ? res.list.length : 0;
  $("saveAll").disabled = false;
  $("saveAll").textContent = saved ? t("g_shareNow", saved.files.length) : t("g_saveAll", n);
  $("saveHint").textContent = canShareFiles() ? t("g_saveHint") : t("g_dlHint");
}
async function prepare(list, onStep) {
  const files = [];
  for (let i = 0; i < list.length; i++) {
    onStep && onStep(i + 1, list.length);
    files.push(new File([await blobOf(list[i].f)], fileName(i), { type: "image/jpeg" }));
  }
  return files;
}
async function deliver(files) {
  if (canShareFiles() && navigator.canShare({ files })) {
    try { await navigator.share({ files }); return true; }
    catch (e) { if (e && e.name === "AbortError") return false; }
  }
  for (const f of files) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    await new Promise((r) => setTimeout(r, 350));
  }
  return true;
}
$("saveAll").onclick = async () => {
  const list = res.list; if (!list.length) return;
  if (saved) { await deliver(saved.files); return; } // iPhone needs a fresh tap to share
  $("saveAll").disabled = true; err("");
  try {
    const files = await prepare(list, (a, b2) => { $("saveAll").textContent = t("g_preparing", { a, b: b2 }); });
    saved = { ids: list.map((x) => x.f).join(), files };
    if (!canShareFiles()) { await deliver(files); saved = null; }
  } catch (e) { err(errText(e)); }
  saveUi();
};

/* ───── viewer ───── */
let lbItem = null, lbFile = null;
function openLb(x) {
  lbItem = x; lbFile = null;
  const img = $("lbImg"); delete img.dataset.fb;
  img.onerror = () => imgFallback(img, x.f);
  img.src = thumb(x.f, 1600);
  $("lbSave").textContent = t("g_save"); $("lbSave").disabled = false;
  $("lb").classList.remove("hidden"); document.body.classList.add("noscroll");
}
function closeLb() { $("lb").classList.add("hidden"); document.body.classList.remove("noscroll"); lbItem = null; $("lbImg").removeAttribute("src"); }
$("lbClose").onclick = closeLb;
$("lb").addEventListener("click", (e) => { if (e.target.classList.contains("lb-stage")) closeLb(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") closeLb(); });
$("lbSave").onclick = async () => {
  if (!lbItem) return;
  if (lbFile) { if (await deliver([lbFile])) $("lbSave").textContent = t("g_savedOne"); return; }
  $("lbSave").disabled = true; $("lbSave").textContent = t("g_saving");
  try {
    const i = res.list.indexOf(lbItem);
    lbFile = (await prepare([lbItem]))[0];
    lbFile = new File([lbFile], fileName(i < 0 ? 0 : i), { type: "image/jpeg" });
    if (canShareFiles()) $("lbSave").textContent = t("g_shareNow", 1);
    else { await deliver([lbFile]); $("lbSave").textContent = t("g_savedOne"); }
  } catch { $("lbSave").textContent = t("g_failLoad"); }
  $("lbSave").disabled = false;
};

(async () => {
  tallaLang.init();
  const get = (f) => fetch(f).then((r) => r.text()).then((s) => s.replace(/<\?xml[^>]*>/, "")).catch(() => "");
  [WM.ar, WM.en] = await Promise.all([get("img/wordmark-ar.svg"), get("img/wordmark-en.svg")]);
  texts();
  boot();
})();
}
