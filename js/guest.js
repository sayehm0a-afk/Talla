// طلّة — صفحة الضيف: موافقة، سيلفي، صوري فقط، حفظ الكل. البصمة تنحفظ على جوال الضيف فقط.
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const F = window.TallaFace, IM = window.TallaImg, A = window.TallaApi;
const REFRESH_MS = 90000;

// الرابط: g.html#<رقم المناسبة>.<معرّف الخادم>
const m = location.hash.slice(1).match(/^([a-z0-9]{6,16})\.(.+)$/);
const evId = m ? m[1] : "";
const b = m ? A.fromId(decodeURIComponent(m[2])) : null;
const api = b ? new A.Api(b) : null;
const KEY = "talla:g:" + evId;
let me = store.json(KEY) || null; // { d: base64, gid, seenAt, code }
let ev = null, res = null, screen = "", busy = false, timer = null;

/* ───── أدوات ───── */
function err(msg, retry) {
  $("gErr").textContent = msg || ""; $("gErr").classList.toggle("hidden", !msg);
  $("retryBox").classList.toggle("hidden", !retry); retryFn = retry || null;
}
let retryFn = null;
$("retryBtn").onclick = () => { const f = retryFn; err(""); f && f(); };
let toastT = null;
function toast(msg) { $("toast").textContent = msg; $("toast").classList.remove("hidden"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.add("hidden"), 3200); }
function ask(msg) {
  return new Promise((r) => {
    $("confirmMsg").textContent = msg; $("confirmBox").classList.remove("hidden");
    $("confirmYes").onclick = () => { $("confirmBox").classList.add("hidden"); r(true); };
    $("confirmNo").onclick = () => { $("confirmBox").classList.add("hidden"); r(false); };
  });
}
function save() { if (me) store.set(KEY, JSON.stringify(me)); }
function gid() { const a = new Uint8Array(9); crypto.getRandomValues(a); return Array.from(a, (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 16); }
function show(id) {
  screen = id;
  for (const s of ["sConsent", "sSelfie", "sSearching", "sResults"]) $(s).classList.toggle("hidden", s !== id);
  $("saveBar").classList.toggle("hidden", !(id === "sResults" && res && res.list.length));
  $("forget").classList.toggle("hidden", !(me && me.d) || id === "sSearching");
}
function paintEngine() {
  const st = F.state;
  document.querySelectorAll("[data-engine]").forEach((el) => {
    if (st.phase === "loading") { el.className = "engine dark is-load"; el.innerHTML = `<p>${esc(t("eng_loading", { p: Math.round(st.progress * 100) }))}</p><div class="progress"><i style="width:${(st.progress * 100).toFixed(1)}%"></i></div>`; }
    else if (st.phase === "error") { el.className = "engine dark is-err"; el.innerHTML = `<p>${esc(t("eng_error"))}</p><button class="btn btn-sm btn-line" data-retry>${esc(t("retry"))}</button>`; el.querySelector("[data-retry]").onclick = () => F.start().catch(() => {}); }
    else { el.className = "engine dark"; el.innerHTML = ""; }
  });
}
F.on(paintEngine);
const thumb = (f, s) => A.thumb(api, f, s);
// صورة Drive ما فتحت (حجب أو بطء): نجيبها من خادم المناسبة
async function imgFallback(img, f) {
  if (img.dataset.fb) return; img.dataset.fb = "1";
  try { img.src = URL.createObjectURL(await blobOf(f)); } catch { img.classList.add("broken"); img.alt = t("g_failLoad"); }
}
const blobs = new Map();
async function blobOf(f) {
  if (blobs.has(f)) return blobs.get(f);
  const r = await api.call("photo", { id: evId, f, code: me && me.code }, { tries: 4, timeout: 120000 });
  const bl = IM.b64ToBlob(r.data, r.mime || "image/jpeg");
  blobs.set(f, bl); return bl;
}

/* ───── الرأس ───── */
function header() {
  tallaLang.apply();
  document.title = ev ? `${ev.design && ev.design.title || ev.name} · طلّة` : "طلّة Talla";
  if (!ev) return;
  const d = ev.design || {};
  $("gName").textContent = d.title || ev.name;
  $("gSub").textContent = d.subtitle != null && d.subtitle !== "" ? d.subtitle : ev.sub || "";
  $("gBy").textContent = ev.studio ? t("g_photographedBy", { name: ev.studio }) : "";
  $("gLogo").classList.toggle("hidden", !ev.logo); if (ev.logo) $("gLogo").src = ev.logo;
  $("tallaFoot").classList.toggle("hidden", ev.brand === false);
}
$("langBtn").onclick = () => { tallaLang.toggle(); header(); paintEngine(); if (screen === "sResults") render(); };

/* ───── البداية ───── */
async function boot() {
  header();
  if (!api) { $("gName").textContent = "طلّة · Talla"; return err(t("g_badLink")); }
  try { ev = (await api.call("event", { id: evId })).event; }
  catch (e) {
    $("gName").textContent = "طلّة · Talla";
    return err(errText(e), ["network", "timeout", "busy", "server", "bad_reply"].includes(e.code) ? boot : null);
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
  F.start().catch(() => {}); // نجهّز المحرك وهو يقرأ
}
$("agree").onchange = () => { $("agreeBtn").disabled = !$("agree").checked; };
$("agreeBtn").onclick = () => {
  err("");
  if (ev.needCode && !$("gCode").value.trim()) { $("gCode").focus(); return err(t("g_codeWrong")); }
  selfieUi("idle"); show("sSelfie"); scrollTo(0, 0);
};

/* ───── السيلفي ───── */
let shotUrl = null;
function selfieUi(st, text) {
  const working = st === "work";
  $("frameBusy").classList.toggle("hidden", !working);
  $("selfieBtns").classList.toggle("hidden", working);
  $("selfieStatus").classList.toggle("hidden", !text);
  $("selfieStatus").textContent = text || "";
  if (st === "idle") { $("shot").classList.add("hidden"); $("frame").classList.remove("has-shot"); }
}
async function onSelfie(e) {
  const file = e.target.files[0]; e.target.value = ""; if (!file) return;
  err(""); selfieUi("work", t("g_reading"));
  let s;
  try { s = await IM.selfie(file); } catch { selfieUi("idle"); return err(t("g_badImage")); }
  if (shotUrl) URL.revokeObjectURL(shotUrl);
  shotUrl = s.preview; $("shot").src = shotUrl; $("shot").style.objectPosition = ""; $("shot").classList.remove("hidden"); $("frame").classList.add("has-shot");
  selfieUi("work", t("g_looking"));
  let face;
  try { face = await s.face(); } catch { selfieUi("idle"); return; } // المحرك يعرض خطأه بنفسه
  if (!face) { selfieUi("idle"); return err(t("g_noFace")); }
  const cx = (face.b[0] + face.b[2] / 2) * 100, cy = (face.b[1] + face.b[3] / 2) * 100;
  $("shot").style.objectPosition = `${cx.toFixed(1)}% ${cy.toFixed(1)}%`;
  me = { d: F.encode([face.d]), gid: (me && me.gid) || gid(), seenAt: 0, code: $("gCode").value.trim() };
  save();
  selfieUi("work", t("g_searching"));
  search(false);
}
$("pickCam").onchange = onSelfie;
$("pickLib").onchange = onSelfie;

/* ───── البحث ───── */
async function search(quietReturn, auto) {
  if (busy) return; busy = true;
  if (!auto) { err(""); show("sSearching"); }
  try {
    const r = await api.call("find", { id: evId, d: me.d, gid: me.gid, code: me.code || "" }, { tries: auto ? 2 : 4 });
    const prevSeen = me.seenAt || 0, prevIds = new Set(res ? res.list.map((x) => x.f) : []);
    res = r; res.prevSeen = prevSeen;
    if (auto) {
      const fresh = r.list.filter((x) => !prevIds.has(x.f));
      if (fresh.length) { toast(t("g_newToast", fresh.length)); render(); }
      else if (screen === "sResults") render(false);
    } else render();
  } catch (e) {
    if (auto) { busy = false; return schedule(); }
    if (e.code === "bad_code") { if (me) { me.code = ""; save(); } busy = false; return consent(t("g_codeWrong")); }
    if (e.code === "closed") { show(""); busy = false; return err(t("g_closed")); }
    if (res) { render(false); err(errText(e)); }
    else if (quietReturn) { show(""); err(errText(e), () => search(true)); }
    else { selfieUi("idle"); show("sSelfie"); err(errText(e), () => search(false)); }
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
  // رجع للصفحة: نبحث فوراً إذا مرّ وقت
  if (me && me.d && screen === "sResults" && Date.now() - (me.lastAt || 0) > 30000) search(false, true); else schedule();
});

/* ───── النتائج ───── */
let saved = null; // صور جاهزة للمشاركة
function render(markSeen = true) {
  const list = res.list, n = list.length, seen = res.prevSeen || 0;
  const isNew = (x) => seen && x.at > seen;
  const fresh = list.filter(isNew);
  $("resTitle").textContent = !n ? t("g_none") : res.unsure ? t("g_maybe") : t("g_found", n);
  $("resMaybe").classList.toggle("hidden", !(n && res.unsure));
  $("resNew").classList.toggle("hidden", !fresh.length);
  if (fresh.length) $("resNew").textContent = t("g_new", fresh.length);
  $("resCount").textContent = res.photos ? t("g_searched", { a: res.photos, b: res.faces }) : "";
  $("emptyBox").classList.toggle("hidden", !!n);
  $("best").classList.toggle("hidden", !n);
  if (n) {
    const top = list[0];
    if ($("bestImg").dataset.f !== top.f) { $("bestImg").dataset.f = top.f; delete $("bestImg").dataset.fb; $("bestImg").src = thumb(top.f, 1200); }
    $("bestImg").onerror = () => imgFallback($("bestImg"), top.f);
    $("best").onclick = () => openLb(top);
    $("bestNew").classList.toggle("hidden", !isNew(top));
  }
  $("grid").innerHTML = list.slice(1).map((x, i) => `<button class="ph" data-i="${i + 1}"><img loading="lazy" src="${esc(thumb(x.f, 500))}" alt="">${isNew(x) ? `<span class="new-dot">${esc(t("g_newBadge"))}</span>` : ""}</button>`).join("");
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

/* ───── الحفظ في الجوال ───── */
const canShareFiles = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/jpeg" })], "t.jpg", { type: "image/jpeg" })] })); } catch { return false; } };
const fileName = (i) => `talla-${evId}-${String(i + 1).padStart(2, "0")}.jpg`;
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
    const bl = await blobOf(list[i].f);
    files.push(new File([bl], fileName(i), { type: "image/jpeg" }));
  }
  return files;
}
async function deliver(files) {
  if (canShareFiles() && navigator.canShare({ files })) {
    try { await navigator.share({ files }); return true; }
    catch (e) { if (e && e.name === "AbortError") return false; }
  }
  for (const f of files) { // بدون مشاركة: تنزيل ملف ملف
    const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    await new Promise((r) => setTimeout(r, 350));
  }
  return true;
}
$("saveAll").onclick = async () => {
  const list = res.list; if (!list.length) return;
  // على الآيفون المشاركة لازم تكون بضغطة مستقلة بعد التجهيز
  if (saved) { await deliver(saved.files); return; }
  $("saveAll").disabled = true; err("");
  try {
    const files = await prepare(list, (a, b2) => { $("saveAll").textContent = t("g_preparing", { a, b: b2 }); });
    saved = { ids: list.map((x) => x.f).join(), files };
    if (!canShareFiles()) { await deliver(files); saved = null; }
  } catch (e) { err(errText(e)); }
  saveUi();
};

/* ───── عارض الصورة ───── */
let lbItem = null, lbFile = null;
function openLb(x) {
  lbItem = x; lbFile = null;
  const img = $("lbImg"); delete img.dataset.fb;
  img.onerror = () => imgFallback(img, x.f);
  img.src = thumb(x.f, 1600);
  $("lbInfo").textContent = "";
  $("lbSave").textContent = t("g_save"); $("lbSave").disabled = false;
  $("lb").classList.remove("hidden"); document.body.classList.add("lb-open");
}
function closeLb() { $("lb").classList.add("hidden"); document.body.classList.remove("lb-open"); lbItem = null; $("lbImg").removeAttribute("src"); }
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

tallaLang.init();
boot();
}
