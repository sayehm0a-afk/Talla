// طلّة — استوديو المصور: الربط، المناسبات، رفع الصور، الباركود، الإعدادات.
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const L = () => tallaLang.current;
const F = window.TallaFace, IM = window.TallaImg, PO = window.TallaPoster, A = window.TallaApi;
const SKEY = "talla:studio";
const DESIGN0 = { template: "talla", title: "", subtitle: "", phrase: "find", customAr: "", customEn: "", languages: "both", logoPlate: false };

let conn = store.json(SKEY); // { b: معرّف الخادم, key, account }
let api = conn ? new A.Api(A.fromId(conn.b) || { url: "", id: "" }) : null;
let events = [], ev = null, tabName = "overview", fmt = "poster";

/* ───────── أدوات الواجهة ───────── */
function flash(msg) { $("flash").textContent = msg || ""; $("flash").classList.toggle("hidden", !msg); if (msg) scrollTo(0, 0); }
let toastT = null;
function toast(msg) { $("toast").textContent = msg; $("toast").classList.remove("hidden"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.add("hidden"), 2600); }
function ask(msg) {
  return new Promise((res) => {
    $("confirmMsg").textContent = msg; $("confirmBox").classList.remove("hidden");
    $("confirmYes").onclick = () => { $("confirmBox").classList.add("hidden"); res(true); };
    $("confirmNo").onclick = () => { $("confirmBox").classList.add("hidden"); res(false); };
  });
}
function show(v) { for (const x of ["vConnect", "vEvents", "vEvent"]) $(x).classList.toggle("hidden", x !== v); }
function guestLink(e) { return new URL("g.html", location.href).href.split("#")[0] + "#" + e.id + "." + encodeURIComponent(api.id); }
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(t("copied")); }
  catch { const r = document.createRange(); const n = document.createElement("textarea"); n.value = text; document.body.appendChild(n); n.select(); try { document.execCommand("copy"); toast(t("copied")); } catch {} n.remove(); }
}
function labels() {
  tallaLang.apply();
  $("barAccount").textContent = conn && conn.account ? conn.account : "";
  paintEngine();
}
$("langBtn").onclick = () => { tallaLang.toggle(); labels(); route(); };

/* حالة محرك التعرف */
function paintEngine() {
  const st = F.state;
  document.querySelectorAll("[data-engine]").forEach((el) => {
    if (st.phase === "loading") { el.className = "engine is-load"; el.innerHTML = `<p>${esc(t("eng_loading", { p: Math.round(st.progress * 100) }))}</p><div class="progress"><i style="width:${(st.progress * 100).toFixed(1)}%"></i></div>`; }
    else if (st.phase === "error") { el.className = "engine is-err"; el.innerHTML = `<p>${esc(t("eng_error"))}</p><button class="btn btn-sm btn-navy" data-retry>${esc(t("retry"))}</button>`; el.querySelector("[data-retry]").onclick = () => F.start().catch(() => {}); }
    else { el.className = "engine"; el.innerHTML = ""; }
  });
}
F.on(paintEngine);

/* ───────── التنقل ───────── */
function route() {
  flash("");
  if (!conn) { show("vConnect"); return renderConnect(); }
  const m = location.hash.match(/^#\/e\/([a-z0-9]+)(?:\/(\w+))?/);
  if (m) { show("vEvent"); openEvent(m[1], m[2]); }
  else { show("vEvents"); loadEvents(); }
}
addEventListener("hashchange", route);

/* ───────── الربط ───────── */
let pendingUrl = null;
function renderConnect() { $("cErr").classList.add("hidden"); labels(); }
$("cGo").onclick = async () => {
  const b = A.backendUrl($("cUrl").value);
  const err = (m) => { $("cErr").textContent = m; $("cErr").classList.remove("hidden"); };
  $("cErr").classList.add("hidden");
  if (!b) return err(t("c_badUrl"));
  const a = new A.Api(b);
  $("cGo").disabled = true; $("cGo").textContent = t("c_connecting");
  try {
    const keyTyped = $("cKey").value.trim();
    if (keyTyped) {
      const r = await a.call("check", { key: keyTyped });
      return finishConnect(b, keyTyped, r.account, false);
    }
    const ping = await a.call("ping", {});
    if (ping.claimed) { pendingUrl = b; $("cKeyBox").classList.remove("hidden"); $("cKey").focus(); return; }
    const r = await a.call("claim", {}, { post: true, tries: 2 });
    finishConnect(b, r.key, r.account, true);
  } catch (e) { err(errText(e)); }
  finally { $("cGo").disabled = false; $("cGo").textContent = t("c_connect"); }
};
function finishConnect(b, key, account, fresh) {
  conn = { b: b.id, key, account: account || "" };
  store.set(SKEY, JSON.stringify(conn));
  api = new A.Api(b);
  if (fresh) { // نعرض المفتاح مرة وحدة
    $("cKeyVal").textContent = key; $("cKeyShow").classList.remove("hidden");
    $("cKeyCopy").onclick = () => copy(key);
    $("cKeyOk").onclick = () => { $("cKeyShow").classList.add("hidden"); location.hash = "#/"; route(); };
    $("cGo").classList.add("hidden");
    return;
  }
  location.hash = "#/"; route();
}

/* ───────── المناسبات ───────── */
async function loadEvents() {
  labels();
  $("evSpin").classList.remove("hidden");
  try {
    const r = await api.call("events", { key: conn.key });
    events = r.events;
    renderEvents();
  } catch (e) {
    if (e.code === "bad_key" || e.code === "not_claimed") return disconnect(true);
    flash(errText(e));
  } finally { $("evSpin").classList.add("hidden"); }
}
function renderEvents() {
  $("evEmpty").classList.toggle("hidden", events.length > 0);
  if (!events.length) $("evForm").classList.remove("hidden");
  $("evList").innerHTML = events.map((e) => `<a class="ev-item" href="#/e/${esc(e.id)}"><span><b>${esc(e.name)}</b><span class="small muted">${esc(e.sub || "")}</span></span><span class="small muted">${esc(t("ev_line", e.photos, e.guests))}${e.closed ? ` · <span class="pill red">${esc(t("a_closed"))}</span>` : ""}</span></a>`).join("");
}
$("evNewBtn").onclick = () => { $("evForm").classList.remove("hidden"); $("nName").focus(); };
$("nCancel").onclick = () => $("evForm").classList.add("hidden");
$("nCreate").onclick = async () => {
  const name = $("nName").value.trim(); if (!name) return $("nName").focus();
  $("nCreate").disabled = true;
  try {
    const r = await api.call("create", { key: conn.key, name, sub: $("nSub").value.trim(), studio: $("nStudio").value.trim() }, { post: true, tries: 2 });
    $("nName").value = $("nSub").value = "";
    location.hash = "#/e/" + r.event.id;
  } catch (e) { flash(errText(e)); }
  finally { $("nCreate").disabled = false; }
};

/* ───────── مناسبة ───────── */
let photos = null; // قائمة صور المناسبة (للتبويب)
async function openEvent(id, tabArg) {
  labels();
  if (!ev || ev.id !== id) {
    ev = events.find((e) => e.id === id) || null; photos = null;
    if (!ev) {
      try { const r = await api.call("photos", { key: conn.key, id }); ev = r.event; photos = r.photos; }
      catch (e) { flash(errText(e)); return; }
    }
  }
  renderEvent(); tab(tabArg || tabName);
}
function design() { return { ...DESIGN0, title: ev.name, subtitle: ev.sub || "", ...(ev.design || {}) }; }
function posterSetup() { PO.set({ qr: PO.qrRows(guestLink(ev)), design: design(), code: ev.code || "", brand: ev.brand !== false, studio: ev.studio || "" }); }
function renderEvent() {
  $("eName").textContent = ev.name; $("eSub").textContent = [ev.sub, ev.studio].filter(Boolean).join(" · ");
  $("eClosed").classList.toggle("hidden", !ev.closed);
  const st = [[ev.photos, "s_photos"], [ev.faces, "s_faces"], [ev.guests, "s_guests"], [ev.found, "s_found"]];
  $("eStats").innerHTML = st.map(([n, k]) => `<div class="card stat"><b>${n || 0}</b><span>${esc(t(k))}</span></div>`).join("");
  $("tabPhotos").textContent = `${t("a_tabPhotos")}${ev.photos ? ` (${ev.photos})` : ""}`;
  const link = guestLink(ev);
  $("gLink").textContent = link; $("goGuest").href = link;
  posterSetup();
  $("qrMini").innerHTML = PO.svg("table", ev.logo || null);
}
function tab(n) {
  tabName = n;
  document.querySelectorAll("#evTabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === n));
  for (const k of ["overview", "design", "photos", "settings"]) $("t-" + k).classList.toggle("hidden", k !== n);
  if (n === "design") renderDesigner();
  if (n === "photos") loadPhotos();
  if (n === "settings") renderSettings();
}
document.querySelectorAll("#evTabs button").forEach((b) => b.onclick = () => tab(b.dataset.t));
$("goDesign").onclick = () => tab("design");
$("gCopy").onclick = () => copy(guestLink(ev));
async function refreshEvent() {
  try { const r = await api.call("events", { key: conn.key }); events = r.events; const e2 = events.find((e) => e.id === ev.id); if (e2) { ev = e2; renderEvent(); } } catch {}
}

/* ───────── رفع الصور: تحليل على الجهاز ثم رفع لـ Drive، صورة بعد صورة ───────── */
let Q = [], qRunning = false, wake = null, qStats = { n: 0, f: 0 };
function qPaint() {
  const done = Q.filter((x) => x.st === "done").length, fail = Q.filter((x) => x.st === "fail").length, active = Q.some((x) => !["done", "fail"].includes(x.st));
  $("upBox").classList.toggle("hidden", !Q.length);
  $("upTitle").textContent = t("up_status", { a: done, b: Q.length });
  $("upBar").style.width = `${Q.length ? Math.round(((done + fail) / Q.length) * 100) : 0}%`;
  $("upNote").classList.toggle("hidden", !active);
  $("upRetry").classList.toggle("hidden", active || !fail);
  $("upClear").classList.toggle("hidden", active);
  const fin = !active && Q.length;
  $("upDone").classList.toggle("hidden", !fin);
  if (fin) { $("upDone").textContent = [qStats.n ? t("up_allDone", qStats.n, qStats.f) : "", fail ? t("up_failed", fail) : ""].filter(Boolean).join(" · "); $("upDone").className = "msg small " + (fail ? "err" : "ok"); }
  const label = (x) => x.st === "done" ? `${t("q_done")} · ${t("q_faces", x.faces)}` : x.st === "ready" ? t("q_ready") : t("q_" + x.st);
  // آخر 60 فقط عشان القائمة ما تثقل الجوال
  $("queue").innerHTML = Q.slice(-60).reverse().map((x) => `<li class="q-${x.st}"><span class="q-name">${esc(x.name)}</span><span class="q-st">${esc(label(x))}</span></li>`).join("");
}
function addFiles(list) {
  if (!ev) return; // المناسبة ما تحمّلت للحين
  const files = [...list].filter((f) => !f.type || f.type.startsWith("image/"));
  if (!files.length) return;
  if (!Q.some((x) => !["done", "fail"].includes(x.st))) { Q = []; qStats = { n: 0, f: 0 }; }
  for (const f of files) Q.push({ file: f, name: f.name || "photo.jpg", st: "wait", ev: ev.id });
  qPaint(); runQueue();
}
async function lockScreen() { try { wake = await navigator.wakeLock?.request("screen"); } catch {} }
async function runQueue() {
  if (qRunning) return; qRunning = true;
  lockScreen();
  try { await F.start(); } catch { qRunning = false; return; }
  // خطّين: التحليل يسبق الرفع بصورة أو صورتين
  const analyser = (async () => {
    for (;;) {
      const x = Q.find((q) => q.st === "wait"); if (!x) break;
      while (Q.filter((q) => q.st === "ready").length >= 2) await new Promise((r) => setTimeout(r, 200));
      x.st = "analyse"; qPaint();
      try { const p = await IM.prepare(x.file); x.prep = p; x.faces = p.faces.length; x.st = "ready"; }
      catch { x.st = "fail"; x.err = "image"; }
      qPaint();
    }
  })();
  const uploader = (async () => {
    for (;;) {
      const x = Q.find((q) => q.st === "ready");
      if (!x) { if (!Q.some((q) => q.st === "wait" || q.st === "analyse")) break; await new Promise((r) => setTimeout(r, 200)); continue; }
      x.st = "upload"; qPaint();
      try {
        const p = x.prep;
        const r = await api.call("upload", { key: conn.key, id: x.ev, name: x.name.replace(/\.\w+$/, "") + ".jpg", w: p.w, h: p.h, img: await IM.blobToB64(p.blob), faces: p.faces.map(({ b, s, q }) => ({ b, s, q })), desc: F.encode(p.faces.map((f) => f.d)) }, { post: true, tries: 5, timeout: 120000 });
        x.st = "done"; x.prep = null; x.file = null; qStats.n++; qStats.f += x.faces;
        if (ev && ev.id === x.ev) { ev.photos = r.photos; ev.faces = r.faces; photos = null; renderEvent(); }
      } catch (e) { x.st = "fail"; x.err = e.code; if (e.code === "bad_key") { flash(t("e_bad_key")); } }
      qPaint();
    }
  })();
  await Promise.all([analyser, uploader]);
  qRunning = false; try { await wake?.release(); } catch {} wake = null;
  qPaint(); refreshEvent();
}
$("files").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
$("drop").addEventListener("dragover", (e) => { e.preventDefault(); $("drop").classList.add("over"); });
$("drop").addEventListener("dragleave", () => $("drop").classList.remove("over"));
$("drop").addEventListener("drop", (e) => { e.preventDefault(); $("drop").classList.remove("over"); addFiles(e.dataTransfer.files); });
$("upRetry").onclick = () => { for (const x of Q) if (x.st === "fail" && x.file) x.st = x.prep ? "ready" : "wait"; qPaint(); runQueue(); };
$("upClear").onclick = () => { Q = []; qPaint(); };
addEventListener("beforeunload", (e) => { if (Q.some((x) => !["done", "fail"].includes(x.st))) { e.preventDefault(); e.returnValue = t("up_leave"); return t("up_leave"); } });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && qRunning) lockScreen(); });

/* ───────── الصور ───────── */
async function loadPhotos() {
  $("phLoading").classList.toggle("hidden", !!photos);
  if (!photos) {
    try { const r = await api.call("photos", { key: conn.key, id: ev.id }); photos = r.photos.sort((a, b) => b.at - a.at); ev = { ...ev, ...r.event }; renderEvent(); }
    catch (e) { flash(errText(e)); photos = []; }
    $("phLoading").classList.add("hidden");
  }
  $("phEmpty").classList.toggle("hidden", photos.length > 0);
  $("phHint").classList.toggle("hidden", !photos.length);
  $("photoGrid").innerHTML = photos.map((p, i) => `<button class="ph" data-i="${i}"><img loading="lazy" src="${esc(A.thumb(api, p.f, 400))}" alt="" onerror="this.classList.add('broken')"><span class="badge${p.faces.length ? "" : " none"}">${esc(t("ph_faces", p.faces.length))}</span></button>`).join("");
  $("photoGrid").querySelectorAll(".ph").forEach((b) => b.onclick = () => openLb(photos[+b.dataset.i]));
}
let lbPhoto = null;
function openLb(p) {
  lbPhoto = p;
  $("lbImg").src = A.thumb(api, p.f, 1600);
  $("lbBoxes").innerHTML = p.faces.map((b) => `<i class="fbox" style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${b[2] * 100}%;height:${b[3] * 100}%"></i>`).join("");
  $("lbInfo").textContent = t("ph_faces", p.faces.length);
  $("lb").classList.remove("hidden"); document.body.classList.add("lb-open");
}
function closeLb() { $("lb").classList.add("hidden"); document.body.classList.remove("lb-open"); lbPhoto = null; $("lbImg").removeAttribute("src"); }
$("lbClose").onclick = closeLb;
$("lb").addEventListener("click", (e) => { if (e.target.classList.contains("lb-stage")) closeLb(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") closeLb(); });
$("lbDelete").onclick = async () => {
  const p = lbPhoto; if (!p || !(await ask(t("ph_deleteConfirm")))) return;
  try {
    const r = await api.call("remove", { key: conn.key, id: ev.id, f: p.f }, { post: true });
    photos = photos.filter((x) => x !== p); ev.photos = r.photos; ev.faces = r.faces;
    closeLb(); renderEvent(); loadPhotos();
  } catch (e) { closeLb(); flash(errText(e)); }
};

/* ───────── مصمم الباركود ───────── */
let saveT = null;
function saveDesign(patch) {
  ev.design = { ...design(), ...patch };
  posterSetup(); renderDesigner(); $("qrMini").innerHTML = PO.svg("table", ev.logo || null);
  clearTimeout(saveT);
  saveT = setTimeout(() => api.call("update", { key: conn.key, id: ev.id, patch: { design: ev.design } }, { post: true }).catch((e) => flash(errText(e))), 700);
}
function renderDesigner() {
  const d = design();
  $("swatches").innerHTML = Object.entries(PO.TEMPLATES).map(([id, tp]) => `<button class="swatch${id === d.template ? " on" : ""}" data-id="${id}"><div class="sw" style="background:${tp.bg}"><i style="border-color:${tp.accent}"></i></div><span>${esc(tp.name[L()])}</span></button>`).join("");
  $("swatches").querySelectorAll("button").forEach((b) => b.onclick = () => saveDesign({ template: b.dataset.id }));
  if (document.activeElement !== $("dTitle")) $("dTitle").value = d.title;
  if (document.activeElement !== $("dSub")) $("dSub").value = d.subtitle;
  $("dPhrase").innerHTML = PO.PHRASES.map((p) => `<option value="${p.id}">${esc(L() === "ar" ? p.ar + " · " + p.en : p.en + " · " + p.ar)}</option>`).join("") + `<option value="custom">${esc(t("d_custom"))}</option>`;
  $("dPhrase").value = d.phrase;
  $("customBox").classList.toggle("hidden", d.phrase !== "custom");
  if (document.activeElement !== $("dCustomAr")) $("dCustomAr").value = d.customAr;
  if (document.activeElement !== $("dCustomEn")) $("dCustomEn").value = d.customEn;
  document.querySelectorAll("#dLangs button").forEach((b) => b.classList.toggle("on", b.dataset.v === d.languages));
  $("dPlate").checked = !!d.logoPlate;
  $("logoRemove").classList.toggle("hidden", !ev.logo);
  $("formats").innerHTML = Object.entries(PO.FORMATS).map(([id, f]) => `<button data-id="${id}" class="${id === fmt ? "on" : ""}">${esc(f.name[L()])}</button>`).join("");
  $("formats").querySelectorAll("button").forEach((b) => b.onclick = () => { fmt = b.dataset.id; renderDesigner(); });
  $("preview").className = "preview-svg" + (fmt === "screen" ? " land" : "");
  $("preview").innerHTML = PO.svg(fmt, ev.logo || null);
}
for (const [id, k] of [["dTitle", "title"], ["dSub", "subtitle"], ["dCustomAr", "customAr"], ["dCustomEn", "customEn"]]) $(id).oninput = () => saveDesign({ [k]: $(id).value.slice(0, 80) });
$("dPhrase").onchange = () => saveDesign({ phrase: $("dPhrase").value });
document.querySelectorAll("#dLangs button").forEach((b) => b.onclick = () => saveDesign({ languages: b.dataset.v }));
$("dPlate").onchange = () => saveDesign({ logoPlate: $("dPlate").checked });
async function setLogo(dataUrl) {
  try {
    const r = await api.call("update", { key: conn.key, id: ev.id, patch: { logo: dataUrl } }, { post: true });
    ev = { ...ev, ...r.event }; renderEvent(); renderDesigner();
  } catch (e) { flash(errText(e)); }
}
$("logoFile").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const img = await IM.loadImg(f);
    // شعار خفيف يكفي للطباعة وصفحة الضيف: PNG حتى 600 بكسل، وإذا كبر نصغّره
    let size = 600, url = "";
    for (let i = 0; i < 4; i++) { url = IM.toCanvas(img, size).toDataURL("image/png"); if (url.length < 38000) break; size = Math.round(size * 0.75); }
    for (const [s2, q] of [[400, 0.85], [320, 0.75], [240, 0.7]]) { if (url.length < 38000) break; url = IM.toCanvas(img, s2).toDataURL("image/jpeg", q); }
    setLogo(url);
  } catch { flash(t("g_badImage")); }
};
$("logoRemove").onclick = () => setLogo("");
$("dlPng").onclick = async () => {
  $("dlStatus").textContent = t("d_rendering"); $("dlPng").disabled = true;
  try {
    posterSetup();
    const blob = await PO.png(fmt, ev.logo || null);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `talla-${ev.id}-${fmt}.png`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    $("dlStatus").textContent = "";
  } catch { $("dlStatus").textContent = t("d_failed"); }
  $("dlPng").disabled = false;
};

/* ───────── الإعدادات ───────── */
function renderSettings() {
  $("sName").value = ev.name; $("sSub").value = ev.sub || ""; $("sStudio").value = ev.studio || ""; $("sCode").value = ev.code || "";
  $("sClosed").checked = !!ev.closed; $("sGroup").checked = ev.group !== false; $("sBrand").checked = ev.brand !== false;
  $("sAccount").textContent = t("c_account", { a: conn.account || "Google" });
  $("sStatus").textContent = "";
}
$("sSave").onclick = async () => {
  $("sSave").disabled = true; $("sStatus").textContent = "";
  try {
    const patch = { name: $("sName").value.trim() || ev.name, sub: $("sSub").value.trim(), studio: $("sStudio").value.trim(), code: $("sCode").value.trim(), closed: $("sClosed").checked, group: $("sGroup").checked, brand: $("sBrand").checked };
    // اسم المناسبة الجديد يمشي على الباركود إذا ما كان المصور كتب عنوان خاص
    const d = design(); if (d.title === ev.name) patch.design = { ...d, title: patch.name }; if (d.subtitle === (ev.sub || "")) patch.design = { ...(patch.design || d), subtitle: patch.sub };
    const r = await api.call("update", { key: conn.key, id: ev.id, patch }, { post: true });
    ev = { ...ev, ...r.event }; renderEvent(); renderSettings(); $("sStatus").textContent = t("saved");
  } catch (e) { flash(errText(e)); }
  $("sSave").disabled = false;
};
async function disconnect(silent) {
  if (!silent && !(await ask(t("c_disconnectConfirm")))) return;
  store.del(SKEY); conn = null; api = null; ev = null; events = [];
  $("cGo").classList.remove("hidden"); $("cKeyBox").classList.add("hidden"); $("cKey").value = "";
  location.hash = "#/"; route();
  if (silent) flash(t("e_bad_key"));
}
$("sDisconnect").onclick = () => disconnect(false);

tallaLang.init();
route();
}
