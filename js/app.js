/* طلّة — the photographer's app.
   First launch: language → welcome → Continue with Google (or the on-device demo) → studio name and logo.
   Then: events, live photo upload into the photographer's own Drive, the guest QR, settings and plans. */
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const I = window.TallaIcons, B = window.TallaBackend, AU = window.TallaAuth, F = window.TallaFace, IM = window.TallaImg, PO = window.TallaPoster;
const C = window.TALLA_CONFIG || {};
const L = () => tallaLang.current;
const root = $("app");
const DESIGN0 = { template: "talla", title: "", subtitle: "", phrase: "find", customAr: "", customEn: "", languages: "both", logoPlate: false, contact: true };
const TRIAL_DAYS = 7, DAY = 864e5;
/* in the iPhone app the free week is Apple's introductory offer; on the web pilot it is counted on the device */
const NA = window.TallaApp || { native: false }, ST = NA.store, isNative = !!(NA.native && ST);
const isAndroid = isNative && NA.platform === "android", isIOS = isNative && !isAndroid;
/* Android: Google Play pays and manages the subscription; iPhone: Apple */
const tg = (k, v) => t(isAndroid && (k + "G") in I18N.ar ? k + "G" : k, v);
const subActive = () => !!(isNative && ST.status && ST.status.active);
const trialDays = () => { const p = isNative && (ST.products.month || ST.products.year); return p ? (p.eligible ? p.introDays : 0) : TRIAL_DAYS; };
const onTrial = () => isNative ? (subActive() ? !!ST.status.trial : !B.demo) : (!profile.plan || profile.plan === "trial");
const trialLeft = () => isNative ? (subActive() ? Math.max(0, Math.ceil(((ST.status.expires || Date.now()) - Date.now()) / DAY)) : 0)
  : Math.max(0, TRIAL_DAYS - Math.floor((Date.now() - (profile.trialStart || Date.now())) / DAY));
const trialOver = () => isNative ? !B.demo && !subActive() : onTrial() && trialLeft() <= 0;
const trialText = () => isNative && !subActive() ? (trialDays() ? t("n_tryFree", { n: trialDays() }) : t("n_subscribe")) : t("tr_left", trialLeft());
/* the studio's contact details: [key, input kind, placeholder]; the first three show up front */
const CONTACT = [["phone", "tel", "c_phonePh"], ["instagram", "handle", "c_handlePh"], ["snapchat", "handle", "c_handlePh"], ["whatsapp", "tel", "c_phonePh"], ["tiktok", "handle", "c_handlePh"], ["x", "handle", "c_handlePh"], ["website", "url", "c_websitePh"], ["email", "email", "c_emailPh"], ["address", "text", "c_addressPh"]];
const PLANS = [
  { id: "month", price: "49.99", per: "p_monthPer", name: "p_month", sub: "p_monthSub" },
  { id: "year", price: "399.99", per: "p_yearPer", name: "p_year", sub: "p_yearSub", hot: "p_best" },
];
const EULA = isAndroid ? "terms.html" : "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

let ART = { ar: "", en: "", lock: "" };
let S = null, profile = null, events = null, ev = null, photos = null, tabName = "overview", fmt = "poster";

/* ───────── small UI helpers ───────── */
function contactRow([k, kind, ph], c) {
  const im = { tel: "tel", url: "url", email: "email" }[kind] || "text";
  return `<label class="cf"><span class="cfi">${I["c_" + k]}</span><span class="grow"><span class="cfl">${esc(t("c_" + k))}</span><input class="input" data-c="${k}" type="${kind === "email" ? "email" : kind === "tel" ? "tel" : "text"}" inputmode="${im}" dir="${k === "address" ? "auto" : "ltr"}" maxlength="${k === "address" ? 120 : 80}" placeholder="${esc(t(ph))}" value="${esc((c || {})[k] || "")}" autocomplete="off" autocapitalize="off" spellcheck="false"></span></label>`;
}
function contactFields(c) {
  c = c || {};
  const more = CONTACT.slice(3), open = more.some(([k]) => c[k]);
  return `<div class="cfs">${CONTACT.slice(0, 3).map((f) => contactRow(f, c)).join("")}</div>
    <details class="cmore"${open ? " open" : ""}><summary>${esc(t("c_more"))}${I.chev}</summary><div class="cfs">${more.map((f) => contactRow(f, c)).join("")}</div></details>`;
}
function readContact(box) { const c = {}; box.querySelectorAll("[data-c]").forEach((i) => { const v = i.value.trim(); if (v) c[i.dataset.c] = v; }); return c; }
/* copy the studio's name and contact details onto every event card, so posters and guest pages show the latest */
async function pushStudio() {
  let list = events;
  if (!list) { try { list = events = await S.events(); } catch { return; } }
  let n = 0;
  for (const e of list) {
    try { const u = await S.update(e, { contact: profile.contact || {}, studio: profile.studio || "" }); Object.assign(e, u); if (ev && ev.id === e.id) Object.assign(ev, u); n++; } catch {}
  }
  if (n) toast(t("c_pushed"));
}
function wm(cls = "") { return `<span class="wm ${cls}">${L() === "en" ? ART.en : ART.ar}</span>`; }
function view(html) { closeSheet(); root.innerHTML = `<div class="screen">${html}</div>`; scrollTo(0, 0); }
let toastT = null;
function toast(msg) {
  let el = $("toast"); if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = msg; el.classList.remove("hidden"); el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.add("hidden"), 2800);
}
function ask(msg, yes = t("yes"), danger = false) {
  return new Promise((res) => {
    const d = document.createElement("div");
    d.innerHTML = `<div class="scrim"></div><div class="dialog"><div class="box"><p>${esc(msg)}</p><div class="row"><button class="btn btn-glass btn-sm" data-n>${esc(t("cancel"))}</button><button class="btn ${danger ? "btn-danger" : "btn-gold"} btn-sm" data-y>${esc(yes)}</button></div></div></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); res(v); };
    d.querySelector("[data-y]").onclick = () => done(true);
    d.querySelector("[data-n]").onclick = () => done(false);
    d.querySelector(".scrim").onclick = () => done(false);
  });
}
let sheetEl = null;
function sheet(html, onClose) {
  closeSheet();
  sheetEl = document.createElement("div");
  sheetEl.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  document.body.appendChild(sheetEl); document.body.classList.add("noscroll");
  sheetEl.querySelector(".scrim").onclick = () => { closeSheet(); onClose && onClose(); };
  return sheetEl.querySelector(".sheet");
}
function closeSheet() { if (sheetEl) { sheetEl.remove(); sheetEl = null; document.body.classList.remove("noscroll"); } }
function swHtml(id, on) { return `<span class="sw"><input type="checkbox" id="${id}"${on ? " checked" : ""}><i></i></span>`; }
function errBox(e) { return `<div class="msg err" role="alert">${esc(errText(e))}</div>`; }
function fmtDate(d) {
  if (!d) return "";
  try { return new Intl.DateTimeFormat(L() === "ar" ? "ar-u-nu-latn-ca-gregory" : "en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return d; }
}
const evLine = (e) => [fmtDate(e.date), e.sub].filter(Boolean).join(" · ");
async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { const n = document.createElement("textarea"); n.value = text; document.body.appendChild(n); n.select(); try { document.execCommand("copy"); } catch {} n.remove(); }
  toast(t("copied"));
}
function pickImage(cb) {
  const i = document.createElement("input"); i.type = "file"; i.accept = "image/*";
  i.onchange = () => { const f = i.files[0]; if (f) cb(f); };
  i.click();
}
async function logoData(file) {
  const img = await IM.loadImg(file);
  let size = 600, url = "";
  for (let k = 0; k < 4; k++) { url = IM.toCanvas(img, size).toDataURL("image/png"); if (url.length < 50000) break; size = Math.round(size * 0.75); }
  for (const [s2, q] of [[400, 0.85], [320, 0.75], [240, 0.7]]) { if (url.length < 50000) break; url = IM.toCanvas(img, s2).toDataURL("image/jpeg", q); }
  return url;
}
function paintEngine() {
  const st = F.state;
  document.querySelectorAll("[data-engine]").forEach((el) => {
    if (st.phase === "loading") el.innerHTML = `<p>${esc(t("eng_loading", { p: Math.round(st.progress * 100) }))}</p><div class="progress"><i style="width:${(st.progress * 100).toFixed(1)}%"></i></div>`;
    else if (st.phase === "error") { el.innerHTML = `<p>${esc(t("eng_error"))}</p><button class="btn btn-line btn-sm mt8" data-retry>${esc(t("retry"))}</button>`; el.querySelector("[data-retry]").onclick = () => F.start().catch(() => {}); }
    else el.innerHTML = "";
  });
}
F.on(paintEngine);

/* ───────── brand art ───────── */
async function loadArt() {
  const get = (f) => fetch(f).then((r) => r.text()).catch(() => "");
  const [ar, en, lock] = await Promise.all([get("img/wordmark-ar.svg"), get("img/wordmark-en.svg"), get("img/lockup.svg")]);
  const clean = (s) => s.replace(/<\?xml[^>]*>/, "").trim();
  ART = { ar: clean(ar), en: clean(en), lock: clean(lock) };
}
function splash() {
  return new Promise((res) => {
    const d = document.createElement("div"); d.className = "splash";
    d.innerHTML = `<div class="in"><div class="lock">${ART.lock}</div><p class="tag">${esc(t("tagline"))}</p></div>`;
    document.body.appendChild(d);
    setTimeout(() => { d.classList.add("out"); res(); setTimeout(() => d.remove(), 800); }, 2300);
  });
}

/* ───────── first launch ───────── */
function langScreen() {
  view(`<div class="onb"><div class="hero">
    ${wm()}
    <h1 class="disp">${esc(t("l_title"))}</h1><p class="lead">${esc(t("l_sub"))}</p>
    <div class="lang-cards">
      <button class="lang-card" data-l="ar"><span><span class="big ar">العربية</span><small>Arabic</small></span><span class="dot">${I.chev}</span></button>
      <button class="lang-card" data-l="en" dir="ltr"><span><span class="big en">English</span><small>الإنجليزية</small></span><span class="dot">${I.chev}</span></button>
    </div></div></div>`);
  root.querySelectorAll("[data-l]").forEach((b) => b.onclick = () => { tallaLang.set(b.dataset.l); welcome(); });
}
function welcome(note) {
  view(`<div class="onb"><div class="hero">
      ${wm()}
      <h1 class="disp">${esc(t("w_title"))}</h1>
      <p class="lead">${esc(t("w_lead"))}</p>
      <div class="feats">
        <div class="feat"><span class="fi">${I.face}</span><div><b>${esc(t("w_f1"))}</b><span>${esc(t("w_f1s"))}</span></div></div>
        <div class="feat"><span class="fi">${I.drive}</span><div><b>${esc(t("w_f2"))}</b><span>${esc(t("w_f2s"))}</span></div></div>
        <div class="feat"><span class="fi">${I.qr}</span><div><b>${esc(t("w_f3"))}</b><span>${esc(t("w_f3s"))}</span></div></div>
      </div>
    </div>
    <div class="actions">
      ${note ? `<div class="msg ${note.ok ? "info" : "err"}">${esc(note.text)}</div>` : ""}
      ${isIOS ? `<button class="btn btn-apple btn-lg btn-block" id="goApple">${I.apple}<span>${esc(t("w_appleBtn"))}</span></button>` : ""}
      <button class="btn ${isIOS ? "btn-glass" : "btn-white"} btn-lg btn-block" id="goGoogle">${I.google}<span>${esc(t("w_google"))}</span></button>
      <p class="apple-note">${I.apple}<span>${esc(t("w_apple"))}</span></p>
      <button class="btn btn-glass btn-block" id="goDemo">${esc(t("w_demo"))}</button>
      <p class="hint center">${esc(t("w_terms"))}</p>
      <div class="center"><button class="textbtn" id="chLang">${esc(t("a_lang"))}</button></div>
    </div></div>`);
  $("goGoogle").onclick = () => {
    if (!B.googleReady) return welcome({ ok: true, text: t("w_notReady") });
    AU.signIn({ lang: L(), back: "#/" });
  };
  if ($("goApple")) $("goApple").onclick = async () => {
    try { await NA.apple.signIn(); NA.haptic("success"); driveScreen(); }
    catch (e) { if (!/cancel/i.test(String(e && (e.code || e.message)))) welcome({ text: t("w_appleFail") }); }
  };
  $("goDemo").onclick = () => { B.setMode("demo"); enter(); };
  $("chLang").onclick = () => { tallaLang.toggle(); welcome(note); };
}
/* after Sign in with Apple: the photos still live in the photographer's own Google Drive */
function driveScreen() {
  const a = NA.apple && NA.apple.account;
  view(`<div class="onb"><div class="hero">
    <div class="empty"><div class="art">${I.drive}</div></div>
    <h1 class="disp">${esc(a && a.name ? t("w_driveHi", { n: a.name.split(" ")[0] }) : t("w_driveTitle"))}</h1><p class="lead">${esc(t("w_driveLead"))}</p></div>
    <div class="actions"><button class="btn btn-white btn-lg btn-block" id="goDrive">${I.google}<span>${esc(t("w_driveBtn"))}</span></button>
    <p class="hint center">${esc(t("w_driveNote"))}</p>
    <button class="btn btn-glass btn-block" id="cancel">${esc(t("back"))}</button></div></div>`);
  $("goDrive").onclick = () => {
    if (!B.googleReady) return toast(t("w_notReady"));
    AU.signIn({ lang: L(), back: "#/" });
  };
  $("cancel").onclick = () => { NA.apple.forget(); welcome(); };
}
function scopeScreen() {
  view(`<div class="onb"><div class="hero">
    <div class="empty"><div class="art">${I.drive}</div></div>
    <h1 class="disp">${esc(t("w_scopeTitle"))}</h1><p class="lead">${esc(t("w_scopeText"))}</p></div>
    <div class="actions"><button class="btn btn-white btn-lg btn-block" id="again">${I.google}<span>${esc(t("w_scopeBtn"))}</span></button>
    <button class="btn btn-glass btn-block" id="cancel">${esc(t("back"))}</button></div></div>`);
  $("again").onclick = () => AU.signIn({ lang: L(), back: "#/", switchAccount: true });
  $("cancel").onclick = async () => { await AU.signOut(); B.setMode(""); welcome(); };
}
function backScreen() {
  const a = AU.account || {};
  view(`<div class="onb"><div class="hero">
    ${wm()}
    <h1 class="disp">${esc(t("w_back"))}</h1><p class="lead">${esc(t("w_backSub", { a: a.email || "Google" }))}</p></div>
    <div class="actions"><button class="btn btn-white btn-lg btn-block" id="cont">${I.google}<span>${esc(t("w_continue"))}</span></button>
    <button class="btn btn-glass btn-block" id="other">${esc(t("w_other"))}</button></div></div>`);
  $("cont").onclick = () => AU.signIn({ quiet: true, lang: L(), back: location.hash || "#/" });
  $("other").onclick = () => AU.signIn({ switchAccount: true, lang: L(), back: "#/" });
}
function loadingView() { view(`<div class="topbar">${wm()}</div><div class="loading"><span class="spin lg"></span></div>`); }
function errorView(e, retry) {
  view(`<div class="topbar">${wm()}</div><div class="mt32">${errBox(e)}<button class="btn btn-line btn-block mt12" id="rt">${esc(t("retry"))}</button></div>`);
  $("rt").onclick = retry;
}
function authLost(e) { return e && (e.code === "auth" || e.code === "scope"); }

/* ───────── sign-in → studio ───────── */
async function enter() {
  S = B.studio(); loadingView();
  try {
    profile = await S.profile();
    if (!B.demo) AU.me().catch(() => {});
  } catch (e) {
    if (authLost(e)) return backScreen();
    return errorView(e, enter);
  }
  if (profile.lang && profile.lang !== L() && !store.get("talla:lang")) tallaLang.set(profile.lang);
  if (!profile.onboarded) return setupScreen();
  if (!profile.trialStart) S.saveProfile({ trialStart: profile.created || Date.now() }).then((p) => { profile = p; }).catch(() => {});
  queueBoot();
  route();
}
function setupScreen() {
  let logo = profile.logo || "";
  const acct = AU.account;
  view(`<div class="topbar">${wm()}</div>
    <div class="ev-head"><span class="step">${esc(t("o_step", { n: 1 }))}</span><h1 class="disp">${esc(t("o_title"))}</h1><p class="sub">${esc(t("o_lead"))}</p></div>
    <div class="card">
      <label class="field" style="margin-top:0"><span>${esc(t("o_name"))}</span><input class="input" id="oName" maxlength="60" placeholder="${esc(t("o_namePh"))}" value="${esc(profile.studio || (acct && acct.name) || "")}"></label>
      <div class="field"><span>${esc(t("o_logo"))}</span>
        <div class="logo-pick"><button class="logo-box" id="oLogoBox" type="button"></button>
          <div class="col" style="gap:6px"><button class="btn btn-line btn-sm" id="oLogo" type="button"></button><button class="textbtn hidden" id="oLogoX" type="button">${esc(t("o_logoRemove"))}</button></div></div></div>
    </div>
    <div id="oErr"></div>
    <button class="btn btn-gold btn-lg btn-block mt24" id="oGo">${esc(t("next"))}</button>`);
  const paint = () => {
    $("oLogoBox").className = "logo-box" + (logo ? " has" : "");
    $("oLogoBox").innerHTML = logo ? `<img src="${esc(logo)}" alt="">` : I.image;
    $("oLogo").textContent = t(logo ? "o_logoChange" : "o_logoBtn");
    $("oLogoX").classList.toggle("hidden", !logo);
  };
  paint();
  $("oLogo").onclick = $("oLogoBox").onclick = () => pickImage(async (f) => { try { logo = await logoData(f); paint(); } catch { toast(t("g_badImage")); } });
  $("oLogoX").onclick = () => { logo = ""; paint(); };
  $("oGo").onclick = async () => {
    const name = $("oName").value.trim(); if (!name) return $("oName").focus();
    $("oGo").disabled = true;
    try { profile = await S.saveProfile({ studio: name, logo, lang: L() }); return setupContact(); }
    catch (e) { $("oErr").innerHTML = errBox(e); if (authLost(e)) backScreen(); }
    finally { const b = $("oGo"); if (b) b.disabled = false; }
  };
}
function setupContact() {
  view(`<div class="topbar"><button class="iconbtn" id="bk" aria-label="${esc(t("back"))}">${I.back}</button>${wm()}<span style="width:40px"></span></div>
    <div class="ev-head"><span class="step">${esc(t("o_step", { n: 2 }))}</span><h1 class="disp">${esc(t("c_title"))}</h1><p class="sub">${esc(t("c_lead"))}</p></div>
    <div class="card" id="oC">${contactFields(profile.contact)}</div>
    <div id="oErr"></div>
    <button class="btn btn-gold btn-lg btn-block mt24" id="oGo">${esc(t("o_go"))}</button>
    <button class="btn btn-glass btn-block mt8" id="oSkip">${esc(t("skip"))}</button>`);
  $("bk").onclick = setupScreen;
  const finish = async (withContact) => {
    $("oGo").disabled = $("oSkip").disabled = true;
    const patch = { onboarded: true, plan: profile.plan || "trial", trialStart: profile.trialStart || Date.now() };
    if (withContact) patch.contact = readContact($("oC"));
    try { profile = await S.saveProfile(patch); toast(t("tr_started")); location.hash = "#/"; route(); }
    catch (e) { $("oErr").innerHTML = errBox(e); if (authLost(e)) backScreen(); $("oGo").disabled = $("oSkip").disabled = false; }
  };
  $("oGo").onclick = () => finish(true);
  $("oSkip").onclick = () => finish(false);
}

/* ───────── routing ───────── */
function route() {
  if (!S || !profile) return;
  const h = location.hash;
  let m;
  if ((m = h.match(/^#\/e\/([A-Za-z0-9_-]+)(?:\/(\w+))?/))) return eventScreen(m[1], m[2]);
  if (h.startsWith("#/me")) return meScreen();
  if (h.startsWith("#/plans")) return plansScreen();
  homeScreen();
}
addEventListener("hashchange", () => { if (S && profile && profile.onboarded) route(); });

/* ───────── home ───────── */
function topbar(left) {
  const a = AU.account, pic = (!B.demo && profile && profile.logo) || (!B.demo && a && a.picture);
  return `<div class="topbar">${left || wm()}<span class="row">${B.demo ? `<span class="pill demo">${esc(t("demo_badge"))}</span>` : ""}<button class="avatar" id="meBtn" aria-label="${esc(t("me_title"))}">${pic ? `<img src="${esc(pic)}" alt="" referrerpolicy="no-referrer">` : I.user}</button></span></div>`;
}
function bindTop() { const b = $("meBtn"); if (b) b.onclick = () => { location.hash = "#/me"; }; }
async function homeScreen() {
  view(`${topbar()}
    <div class="hello"><h1 class="disp">${esc(profile.studio ? t("h_hi", { n: profile.studio }) : t("h_hiPlain"))}</h1><p>${esc(t("h_sub"))}</p></div>
    ${onTrial() ? `<a class="trialbar${trialOver() && !isNative ? " over" : ""}" href="#/plans"><span class="ti">${I.sparkle}</span><span class="grow">${esc(trialText())}</span><span class="end">${esc(t("tr_cta"))}${I.chev}</span></a>` : ""}
    ${uploadBanner()}
    <button class="btn btn-gold btn-lg btn-block newbtn" id="newEv">${I.plus}<span>${esc(t("h_new"))}</span></button>
    <div id="evs">${events ? "" : `<div class="loading"><span class="spin lg"></span></div>`}</div>
    ${B.demo ? `<p class="hint center mt24">${esc(t("demo_note"))}</p>` : ""}`);
  bindTop(); bindBanner();
  $("newEv").onclick = newEventSheet;
  if (events) paintEvents();
  try { events = await S.events(); paintEvents(); }
  catch (e) { if (authLost(e)) return backScreen(); if (!events) $("evs").innerHTML = errBox(e); }
}
function paintEvents() {
  const box = $("evs"); if (!box) return;
  if (!events.length) {
    box.innerHTML = `<div class="empty"><div class="art">${I.arch}</div><h3 class="disp">${esc(t("h_empty"))}</h3><p>${esc(t("h_emptySub"))}</p>${onTrial() && !trialOver() ? `<span class="free-badge">${I.sparkle.replace("<svg", '<svg width="14" height="14"')}${esc(t("h_free"))}</span>` : ""}</div>`;
    return;
  }
  box.innerHTML = `<div class="events">${events.map((e, i) => `<button class="evc" data-id="${esc(e.id)}" style="animation-delay:${i * 0.05}s">
      <span class="cover">${e.cover ? `<img src="${esc(S.thumb(e.cover, 900))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : `<span class="arch">${I.arch}</span>`}</span>
      <span class="pill${e.closed ? " off" : ""}"><i></i>${esc(t(e.closed ? "ev_closed" : "ev_live"))}</span>
      <span class="body"><h3>${esc(e.name)}</h3><span class="meta">${esc([evLine(e), t("ev_line", e.photos || 0, e.faces || 0)].filter(Boolean).join(" · "))}</span></span>
    </button>`).join("")}</div>`;
  box.querySelectorAll(".evc").forEach((b) => b.onclick = () => { location.hash = "#/e/" + b.dataset.id; });
}
function newEventSheet() {
  if (trialOver()) return plansSheet(() => { if (!trialOver()) newEventSheet(); });
  const first = onTrial();
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const sh = sheet(`<h2 class="disp">${esc(t("n_title"))}</h2>
    ${first ? `<div class="msg info mt12">${esc(t("n_free"))}</div>` : ""}
    <label class="field"><span>${esc(t("n_name"))}</span><input class="input" id="nName" maxlength="80" placeholder="${esc(t("n_namePh"))}" autocomplete="off"></label>
    <label class="field"><span>${esc(t("n_date"))}</span><input class="input" id="nDate" type="date" value="${today}"></label>
    <label class="field"><span>${esc(t("n_place"))}</span><input class="input" id="nPlace" maxlength="80" placeholder="${esc(t("n_placePh"))}" autocomplete="off"></label>
    <div id="nErr"></div>
    <button class="btn btn-gold btn-lg btn-block mt20" id="nGo">${esc(t("n_create"))}</button>`);
  setTimeout(() => sh.querySelector("#nName").focus(), 350);
  sh.querySelector("#nGo").onclick = async () => {
    const name = sh.querySelector("#nName").value.trim(); if (!name) return sh.querySelector("#nName").focus();
    const btn = sh.querySelector("#nGo"); btn.disabled = true; btn.innerHTML = `<span class="spin"></span>`;
    try {
      const e = await S.create({ name, date: sh.querySelector("#nDate").value, sub: sh.querySelector("#nPlace").value.trim(), studio: profile.studio || "", logo: profile.logo || "", contact: profile.contact || {} });
      e.photos = 0; e.faces = 0; events = [e, ...(events || [])];
      closeSheet(); location.hash = "#/e/" + e.id;
    } catch (er) {
      if (authLost(er)) { closeSheet(); return backScreen(); }
      sh.querySelector("#nErr").innerHTML = errBox(er); btn.disabled = false; btn.textContent = t("n_create");
    }
  };
}

/* ───────── plans ───────── */
function plansHtml(gate) {
  if (isNative) return nativePlansHtml(gate);
  const cur = profile.plan || "trial";
  return `${gate && trialOver() ? `<p class="muted mt8">${esc(t("tr_endSub"))}</p>` : `<p class="muted mt8">${esc(t("p_lead"))}</p>`}
    ${onTrial() ? `<div class="trialbar static mt16${trialOver() ? " over" : ""}"><span class="ti">${I.sparkle}</span><span class="grow">${esc(t("tr_left", trialLeft()))}</span></div>` : ""}
    <div class="msg info mt16">${esc(t("p_pilot"))}</div>
    <div class="plans">${PLANS.map((p) => `<div class="plan${p.hot ? " hot" : ""}">
      ${p.hot ? `<span class="ribbon">${esc(t(p.hot))}</span>` : ""}
      <h3>${esc(t(p.name))}</h3>
      <div class="price"><b>${p.price}</b><span>${esc(t("p_sar"))} · ${esc(t(p.per))}</span></div>
      <p class="ps">${esc(t(p.sub))}</p>
      <button class="btn ${cur === p.id ? "btn-glass" : p.hot ? "btn-gold" : "btn-line"} btn-block" data-plan="${p.id}"${cur === p.id ? " disabled" : ""}>${esc(cur === p.id ? t("p_current") : t("p_choose"))}</button>
    </div>`).join("")}</div>
    <ul class="perks">${["p_f1", "p_f2", "p_f3", "p_f4"].map((k) => `<li>${esc(t(k))}</li>`).join("")}</ul>
    ${gate ? `<button class="btn btn-glass btn-block mt24" id="pCont">${esc(t("cancel"))}</button>` : ""}`;
}
/* the App Store paywall: real prices from Apple, the free week, renewal terms, restore and manage */
function nativePlansHtml(gate) {
  const cur = ST.plan(), days = trialDays(), P = ST.products;
  const price = (p) => (P[p.id] && P[p.id].price) || `${p.price} ${t("p_sar")}`;
  const m = P.month && P.month.amount, y = P.year && P.year.amount;
  const save = m && y ? Math.round(100 * (1 - y / (12 * m))) : 33;
  const active = subActive();
  return `<p class="muted mt8">${esc(active ? (ST.status.expires ? t("p_activeUntil", { d: fmtDate(new Date(ST.status.expires).toISOString().slice(0, 10)) }) : t("p_activeG")) : gate && !days ? t("tr_endSub") : t("p_leadNative", { n: days }))}</p>
    <div class="plans">${PLANS.map((p) => `<div class="plan${p.hot ? " hot" : ""}">
      ${p.hot ? `<span class="ribbon">${esc(t("p_save", { n: save }))}</span>` : ""}
      <h3>${esc(t(p.name))}</h3>
      <div class="price"><b dir="ltr">${esc(price(p))}</b><span>${esc(t(p.per))}</span></div>
      <p class="ps">${esc(t(p.sub))}</p>
      ${!active && days ? `<span class="trial-chip">${I.sparkle.replace("<svg", '<svg width="13" height="13"')}${esc(t("p_trialChip", { n: days }))}</span>` : ""}
      <button class="btn ${cur === p.id ? "btn-glass" : p.hot ? "btn-gold" : "btn-line"} btn-block" data-plan="${p.id}"${cur === p.id ? " disabled" : ""}>${esc(cur === p.id ? t("p_current") : !active && days ? t("p_startTrial", { n: days }) : t("p_subscribe"))}</button>
    </div>`).join("")}</div>
    <ul class="perks">${["p_f1", "p_f2", "p_f3", "p_f4"].map((k) => `<li>${esc(t(k))}</li>`).join("")}</ul>
    <p class="paywall-fine">${esc(tg("p_fine"))}</p>
    <div class="paywall-links"><button class="textbtn" id="pRestore">${esc(t("p_restore"))}</button>${active ? `<button class="textbtn" id="pManage">${esc(t("p_manage"))}</button>` : ""}<a href="${EULA}" target="_blank" rel="noopener">${esc(t("p_eula"))}</a><a href="privacy.html" target="_blank" rel="noopener">${esc(t("privacy"))}</a></div>
    ${gate ? `<button class="btn btn-glass btn-block mt16" id="pCont">${esc(t("cancel"))}</button>` : ""}`;
}
async function choosePlan(id) {
  if (isNative) {
    const r = await ST.buy(id);
    if (r === "ok") { NA.haptic("success"); toast(t("p_ok")); return true; }
    if (r !== "cancelled") toast(t(r === "pending" ? "p_pending" : r === "unavailable" ? "p_unavail" : "e_generic"));
    return false;
  }
  try { profile = await S.saveProfile({ plan: id, planAt: Date.now() }); } catch (e) { toast(errText(e)); return false; }
  const p = PLANS.find((x) => x.id === id);
  toast(t("p_chosen", { p: t(p.name) }));
  return true;
}
function bindPlans(box, done, stay) {
  box.querySelectorAll("[data-plan]").forEach((b) => b.onclick = async () => { b.disabled = true; const ok = await choosePlan(b.dataset.plan); b.disabled = false; if (ok) done(); else if (stay) stay(); });
  const r = box.querySelector("#pRestore");
  if (r) r.onclick = async () => { r.disabled = true; const s = await ST.restore(); r.disabled = false; toast(t(s && s.active ? "p_restored" : "p_noRestore")); if (s && s.active) done(); };
  const m = box.querySelector("#pManage");
  if (m) m.onclick = async () => { await ST.manage(); await ST.refresh(); done(); };
}
function plansSheet(then) {
  const sh = sheet(`<h2 class="disp">${esc(t(trialOver() ? (isNative ? "p_title" : "tr_endTitle") : "p_title"))}</h2>${plansHtml(true)}`);
  bindPlans(sh, () => { closeSheet(); then && then(); });
  sh.querySelector("#pCont").onclick = closeSheet;
}
function plansScreen() {
  view(`${topbar(`<button class="iconbtn" id="bk" aria-label="${esc(t("back"))}">${I.back}</button>`)}
    <div class="ev-head"><h1 class="disp">${esc(t("p_title"))}</h1></div>${plansHtml(false)}`);
  bindTop(); $("bk").onclick = () => history.length > 1 ? history.back() : (location.hash = "#/me");
  bindPlans(root, plansScreen, isNative ? null : plansScreen);
}

/* ───────── account & settings ───────── */
function meScreen() {
  const a = AU.account || {};
  const plan = isNative ? (!subActive() ? t("p_none") : ST.status.trial ? t("tr_left", trialLeft()).replace(/^[^:]*:\s*/, "") : t(ST.plan() === "year" ? "p_year" : "p_month"))
    : onTrial() ? t("tr_left", trialLeft()).replace(/^[^:]*:\s*/, "") : t((PLANS.find((p) => p.id === profile.plan) || PLANS[0]).name);
  const standalone = isNative || matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const apple = isNative && NA.apple.account;
  view(`${topbar(`<button class="iconbtn" id="bk" aria-label="${esc(t("back"))}">${I.back}</button>`)}
    <div class="ev-head"><h1 class="disp">${esc(t("me_title"))}</h1></div>
    <div class="sect"><div class="label">${esc(t("me_profile"))}</div><div class="card">
      <label class="field" style="margin-top:0"><span>${esc(t("o_name"))}</span><input class="input" id="mName" maxlength="60" value="${esc(profile.studio || "")}"></label>
      <div class="field"><span>${esc(t("o_logo"))}</span><div class="logo-pick"><button class="logo-box" id="mLogoBox" type="button"></button>
        <div class="col" style="gap:6px"><button class="btn btn-line btn-sm" id="mLogo" type="button"></button><button class="textbtn" id="mLogoX" type="button">${esc(t("o_logoRemove"))}</button></div></div></div>
    </div></div>
    <div class="sect"><div class="label">${esc(t("c_section"))}</div><div class="card" id="mC"><p class="hint" style="margin:0 0 4px">${esc(t("c_lead"))}</p>${contactFields(profile.contact)}</div>
      <button class="btn btn-gold btn-block mt16" id="mSave">${esc(t("save"))}</button></div>
    <div class="sect"><div class="label">${esc(t("st_title"))}</div><div class="list">
      ${B.demo ? `<div class="li"><span class="lic">${I.phone}</span><span class="grow"><span class="t">${esc(t("st_device"))}</span><span class="s">${esc(t("st_deviceSub"))}</span></span><span class="end">${I.check}</span></div>`
        : `<div class="li"><span class="lic">${I.drive}</span><span class="grow"><span class="t">${esc(t("st_drive"))}</span><span class="s">${esc(a.email || "")}</span></span><span class="end on">${I.check}</span></div>
      <a class="li" id="mDrive" target="_blank" rel="noopener"><span class="lic">${I.folder}</span><span class="grow"><span class="t" id="mFolder">${esc(t("st_folder"))}</span><span class="s">${esc(t("me_driveSub"))}</span></span><span class="end">${I.open}</span></a>
      <button class="li" id="mRen"><span class="lic">${I.gear}</span><span class="grow"><span class="t">${esc(t("st_rename"))}</span></span><span class="end">${I.chev}</span></button>`}
      ${["st_icloud", "st_onedrive", "st_dropbox"].map((k) => `<div class="li soon"><span class="lic">${I.cloud}</span><span class="grow"><span class="t">${esc(t(k))}</span></span><span class="end"><span class="pill">${esc(t("st_soon"))}</span></span></div>`).join("")}
    </div><p class="hint mt8">${esc(t("st_note"))}</p></div>
    <div class="sect"><div class="label">${esc(t("me_account"))}</div><div class="list">
      <div class="li"><span class="lic">${B.demo ? I.phone : I.user}</span><span class="grow"><span class="t">${esc(B.demo ? t("me_demo") : t("me_google"))}</span><span class="s">${esc(B.demo ? t("demo_note") : a.email || "")}</span></span></div>
      ${apple ? `<div class="li"><span class="lic">${I.apple}</span><span class="grow"><span class="t">${esc(t("me_apple"))}</span><span class="s">${esc(apple.email || apple.name || "")}</span></span><span class="end on">${I.check}</span></div>` : ""}
      <a class="li" href="#/plans"><span class="lic">${I.crown}</span><span class="grow"><span class="t">${esc(t("me_plan"))}</span></span><span class="end">${esc(plan)}${I.chev}</span></a>
      ${isNative ? `<button class="li" id="mRestore"><span class="lic">${I.sparkle}</span><span class="grow"><span class="t">${esc(t("p_restore"))}</span></span><span class="end">${I.chev}</span></button>` : ""}
      ${subActive() ? `<button class="li" id="mManage"><span class="lic">${I.gear}</span><span class="grow"><span class="t">${esc(t("p_manage"))}</span></span><span class="end">${I.chev}</span></button>` : ""}
    </div></div>
    <div class="sect"><div class="label">${esc(t("me_app"))}</div><div class="list">
      <button class="li" id="mLang"><span class="lic">${I.globe}</span><span class="grow"><span class="t">${esc(t("me_lang"))}</span></span><span class="end">${L() === "ar" ? "العربية" : "English"}${I.chev}</span></button>
      ${standalone ? "" : `<div class="li"><span class="lic">${I.phone}</span><span class="grow"><span class="t">${esc(t("me_install"))}</span><span class="s">${esc(t("me_installSub"))}</span></span></div>`}
      <button class="li danger" id="mOut"><span class="lic">${I.out}</span><span class="grow"><span class="t">${esc(t(B.demo ? "me_demoOut" : "me_out"))}</span></span></button>
      ${B.demo ? "" : `<button class="li danger" id="mDel"><span class="lic">${I.trash || I.out}</span><span class="grow"><span class="t">${esc(t("me_del"))}</span><span class="s">${esc(t("me_delSub"))}</span></span></button>`}
    </div></div>
    <p class="hint center mt24">طلّة · Talla ${esc(C.VERSION || "")}</p>
    <p class="hint center"><a href="privacy.html" target="_blank" rel="noopener">${t("privacy")}</a> · <a href="terms.html" target="_blank" rel="noopener">${t("terms")}</a></p>`);
  bindTop();
  $("bk").onclick = () => { location.hash = "#/"; };
  if ($("mRestore")) $("mRestore").onclick = async () => { const s = await ST.restore(); toast(t(s && s.active ? "p_restored" : "p_noRestore")); meScreen(); };
  if ($("mManage")) $("mManage").onclick = async () => { await ST.manage(); await ST.refresh(); meScreen(); };
  if ($("mDel")) $("mDel").onclick = deleteAccount;
  let logo = profile.logo || "";
  const paint = () => {
    $("mLogoBox").className = "logo-box" + (logo ? " has" : "");
    $("mLogoBox").innerHTML = logo ? `<img src="${esc(logo)}" alt="">` : I.image;
    $("mLogo").textContent = t(logo ? "o_logoChange" : "o_logoBtn");
    $("mLogoX").classList.toggle("hidden", !logo);
  };
  paint();
  $("mLogo").onclick = $("mLogoBox").onclick = () => pickImage(async (f) => { try { logo = await logoData(f); paint(); } catch { toast(t("g_badImage")); } });
  $("mLogoX").onclick = () => { logo = ""; paint(); };
  $("mSave").onclick = async () => {
    $("mSave").disabled = true;
    const before = JSON.stringify([profile.studio || "", profile.contact || {}]);
    try {
      profile = await S.saveProfile({ studio: $("mName").value.trim(), logo, contact: readContact($("mC")) });
      toast(t("saved"));
      if (JSON.stringify([profile.studio || "", profile.contact || {}]) !== before) pushStudio();
    } catch (e) { toast(errText(e)); }
    const b = $("mSave"); if (b) b.disabled = false;
  };
  if ($("mDrive")) {
    S.rootUrl().then((u) => { if ($("mDrive")) $("mDrive").href = u; }).catch(() => {});
    S.rootName().then((n) => { if ($("mFolder") && n) $("mFolder").textContent = n; }).catch(() => {});
    $("mRen").onclick = () => {
      const sh = sheet(`<h2 class="disp">${esc(t("st_rename"))}</h2><label class="field"><span>${esc(t("st_renamePh"))}</span><input class="input" id="rnI" maxlength="60" value="${esc($("mFolder").textContent)}"></label><button class="btn btn-gold btn-lg btn-block mt20" id="rnGo">${esc(t("save"))}</button>`);
      sh.querySelector("#rnGo").onclick = async () => {
        const v = sh.querySelector("#rnI").value.trim(); if (!v) return;
        sh.querySelector("#rnGo").disabled = true;
        try { const n = await S.renameRoot(v); closeSheet(); if ($("mFolder")) $("mFolder").textContent = n; toast(t("st_renamed")); }
        catch (e) { toast(errText(e)); sh.querySelector("#rnGo").disabled = false; }
      };
    };
  }
  $("mLang").onclick = async () => { tallaLang.toggle(); S.saveProfile({ lang: L() }).catch(() => {}); meScreen(); };
  $("mOut").onclick = async () => {
    if (!(await ask(t(B.demo ? "me_demoOutConfirm" : "me_outConfirm"), t(B.demo ? "me_demoOut" : "me_out"), true))) return;
    Q = []; await qdb.clear().catch(() => {});
    if (B.demo) await B.endDemo(); else { await AU.signOut(); B.setMode(""); }
    S = null; profile = null; events = null; ev = null; location.hash = "";
    welcome();
  };
}

/* ───────── one event ───────── */
async function eventScreen(id, tabArg) {
  if (!ev || ev.id !== id) {
    ev = (events || []).find((e) => e.id === id) || null; photos = null;
    if (!ev) {
      loadingView();
      try { const r = await S.event(id); ev = r.event; }
      catch (e) { if (authLost(e)) return backScreen(); return errorView(e, () => eventScreen(id, tabArg)); }
    }
  }
  tabName = tabArg || "overview";
  view(`${topbar(`<button class="iconbtn" id="bk" aria-label="${esc(t("back"))}">${I.back}</button>`)}
    <div class="ev-head"><h1 class="disp" id="eName"></h1><p class="sub" id="eSub"></p></div>
    ${uploadBanner()}
    <div class="seg tabs" id="tabs">${["overview", "photos", "qr", "settings"].map((k) => `<button data-t="${k}">${esc(t("t_" + k))}</button>`).join("")}</div>
    <div id="tab" class="mt16"></div>`);
  bindTop(); bindBanner();
  $("bk").onclick = () => { location.hash = "#/"; };
  $("tabs").querySelectorAll("button").forEach((b) => b.onclick = () => { history.replaceState(null, "", "#/e/" + ev.id + "/" + b.dataset.t); tab(b.dataset.t); });
  head(); tab(tabName);
}
function head() {
  if (!$("eName")) return;
  $("eName").textContent = ev.name;
  $("eSub").textContent = [evLine(ev), ev.closed ? t("ev_closed") : ""].filter(Boolean).join(" · ");
}
function tab(n) {
  tabName = n;
  $("tabs").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.t === n));
  ({ overview: tabOverview, photos: tabPhotos, qr: tabQr, settings: tabSettings })[n]();
}
const design = () => ({ ...DESIGN0, title: ev.name, subtitle: [fmtDate(ev.date), ev.sub].filter(Boolean).join(" · "), ...(ev.design || {}) });
function posterSetup() { PO.set({ qr: PO.qrRows(B.guestLink(ev)), design: design(), code: ev.code || "", brand: ev.brand !== false, studio: ev.studio || "", contact: ev.contact || {} }); }

function tabOverview() {
  posterSetup();
  const link = B.guestLink(ev);
  $("tab").innerHTML = `
    <div class="stats"><div class="stat"><b id="stP">${ev.photos || 0}</b><span>${esc(t("s_photos"))}</span></div><div class="stat"><b id="stF">${ev.faces || 0}</b><span>${esc(t("s_faces"))}</span></div></div>
    <label class="drop mt16" id="drop"><span class="di">${I.upload}</span><h3>${esc(t("a_upload"))}</h3><p>${esc(t("a_uploadSub"))}</p>
      <span class="btn btn-gold btn-sm mt8">${esc(t("a_pick"))}</span><input type="file" id="files" accept="image/*" multiple class="vh"></label>
    <div class="engine" data-engine></div>
    <div class="card mt12 hidden" id="upBox">
      <div class="row"><b class="grow" id="upTitle"></b><button class="textbtn hidden" id="upClear">${esc(t("up_clear"))}</button></div>
      <div class="progress mt8"><i id="upBar"></i></div>
      <p class="hint" id="upNote">${esc(t("up_keepOpen"))}</p>
      <div class="msg small hidden" id="upDone"></div>
      <button class="btn btn-line btn-sm hidden mt8" id="upRetry">${esc(t("up_retry"))}</button>
      <ul class="queue" id="queue"></ul>
    </div>
    <div class="sect"><div class="label">${esc(t("g_share"))}</div><div class="card gold">
      <div class="share"><div class="qr" id="qrMini">${PO.svg("table", ev.logo || null).replace(/<svg /, '<svg preserveAspectRatio="xMidYMid slice" ')}</div>
        <div class="grow"><p class="small muted">${esc(t("g_shareSub"))}</p></div></div>
      <div class="linkbox">${esc(isNative ? link.replace(/^(capacitor|https?):\/\/localhost\//, NA.publicBase) : link)}</div>
      <div class="row wrap mt12">
        <button class="btn btn-gold btn-sm grow" id="gShare">${I.share.replace("<svg", '<svg class="ic"')}<span>${esc(t(navigator.share ? "g_send" : "g_copy"))}</span></button>
        <a class="btn btn-glass btn-sm grow" href="${esc(link)}" target="_blank" rel="noopener">${esc(t("g_open"))}</a>
      </div>
      <button class="btn btn-line btn-block btn-sm mt8" id="gDesign">${I.qr.replace("<svg", '<svg class="ic"')}<span>${esc(t("g_design"))}</span></button>
    </div></div>`;
  // the mini QR shows just the code itself
  $("qrMini").innerHTML = qrOnly(link);
  $("gShare").onclick = async () => { if (navigator.share) { try { await navigator.share({ title: ev.name, url: link }); } catch {} } else copy(link); };
  $("gDesign").onclick = () => { history.replaceState(null, "", "#/e/" + ev.id + "/qr"); tab("qr"); };
  $("files").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
  const drop = $("drop");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); addFiles(e.dataTransfer.files); });
  $("upRetry").onclick = () => { for (const x of Q) if (x.st === "fail") x.st = x.prep ? "ready" : "wait"; qPaint(); runQueue(); };
  $("upClear").onclick = () => { Q = Q.filter((x) => !["done", "fail"].includes(x.st)); qPaint(); };
  paintEngine(); qPaint();
}
function qrOnly(text) {
  const rows = PO.qrRows(text), n = rows.length;
  let d = "";
  rows.forEach((r, y) => { for (let x = 0; x < n; x++) if (r[x] === "1") d += `M${x} ${y}h1v1h-1z`; });
  return `<svg viewBox="-1 -1 ${n + 2} ${n + 2}" shape-rendering="crispEdges"><path d="${d}" fill="#1B1F3B"/></svg>`;
}

/* photos */
async function tabPhotos() {
  $("tab").innerHTML = `<div id="phBox">${photos ? "" : `<div class="loading"><span class="spin lg"></span></div>`}</div>`;
  if (!photos) {
    try { photos = (await S.photos(ev)).sort((a, b) => b.at - a.at); }
    catch (e) { if (authLost(e)) return backScreen(); $("phBox").innerHTML = errBox(e); return; }
  }
  if (tabName !== "photos" || !$("phBox")) return;
  if (!photos.length) { $("phBox").innerHTML = `<div class="empty"><div class="art">${I.images}</div><h3>${esc(t("ph_empty"))}</h3><p>${esc(t("ph_emptySub"))}</p></div>`; return; }
  $("phBox").innerHTML = `<div class="pgrid">${photos.map((p, i) => `<button class="ph" data-i="${i}"><img loading="lazy" src="${esc(S.thumb(p.f, 400))}" alt="" referrerpolicy="no-referrer" onerror="this.classList.add('broken')"><span class="badge${p.faces.length ? "" : " none"}">${esc(t("ph_faces", p.faces.length))}</span></button>`).join("")}</div>`;
  $("phBox").querySelectorAll(".ph").forEach((b) => b.onclick = () => openLb(photos[+b.dataset.i]));
}
function openLb(p) {
  const d = document.createElement("div"); d.className = "lb"; d.setAttribute("role", "dialog");
  d.innerHTML = `<div class="lb-top"><button class="iconbtn" data-x aria-label="${esc(t("close"))}">✕</button><span class="small muted">${esc(t("ph_faces", p.faces.length))}</span></div>
    <div class="lb-stage"><div class="lb-fig"><img src="${esc(S.thumb(p.f, 1600))}" alt="" referrerpolicy="no-referrer">${p.faces.map((b) => `<i class="fbox" style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${b[2] * 100}%;height:${b[3] * 100}%"></i>`).join("")}</div></div>
    <div class="lb-bot"><span></span><button class="btn btn-danger btn-sm" data-del>${I.trash.replace("<svg", '<svg class="ic"')}<span>${esc(t("ph_delete"))}</span></button></div>`;
  document.body.appendChild(d); document.body.classList.add("noscroll");
  const close = () => { d.remove(); document.body.classList.remove("noscroll"); };
  d.querySelector("[data-x]").onclick = close;
  d.querySelector(".lb-stage").onclick = (e) => { if (e.target.classList.contains("lb-stage")) close(); };
  d.querySelector("[data-del]").onclick = async () => {
    if (!(await ask(t("ph_deleteConfirm"), t("del"), true))) return;
    try {
      await S.removePhoto(ev, p.f);
      photos = photos.filter((x) => x !== p); ev.photos = Math.max(0, (ev.photos || 1) - 1); ev.faces = Math.max(0, (ev.faces || 0) - p.faces.length);
      close(); tabPhotos();
    } catch (e) { toast(errText(e)); }
  };
}

/* QR designer */
let saveT = null;
function saveDesign(patch) {
  ev.design = { ...design(), ...patch };
  posterSetup(); renderPreview();
  clearTimeout(saveT);
  saveT = setTimeout(() => S.update(ev, { design: ev.design }).then((e2) => { ev = { ...ev, ...e2 }; }).catch((e) => toast(errText(e))), 800);
}
function renderPreview() {
  const pv = $("pv"); if (!pv) return;
  pv.className = "pv" + (fmt === "screen" ? " land" : "");
  pv.innerHTML = PO.svg(fmt, ev.logo || null);
}
function tabQr() {
  posterSetup();
  const d = design();
  $("tab").innerHTML = `
    <div class="preview"><div class="pv" id="pv"></div></div>
    <div class="seg mt12" id="fmts">${Object.entries(PO.FORMATS).map(([id, f]) => `<button data-id="${id}" class="${id === fmt ? "on" : ""}">${esc(f.name[L()].replace(/\s[\d×]+$/, ""))}</button>`).join("")}</div>
    <button class="btn btn-gold btn-lg btn-block mt16" id="dl">${I.download.replace("<svg", '<svg class="ic"')}<span>${esc(t("d_download"))}</span></button>
    <p class="hint center" id="dlSt">${esc(PO.FORMATS[fmt].name[L()])}</p>
    <div class="sect"><div class="label">${esc(t("d_template"))}</div>
      <div class="swatches" id="sws">${Object.entries(PO.TEMPLATES).map(([id, tp]) => `<button class="swatch${id === d.template ? " on" : ""}" data-id="${id}"><div class="sw2" style="background:linear-gradient(160deg,${tp.bg},${tp.bg2})"><i style="border-color:${tp.accent}"></i></div><span>${esc(tp.name[L()])}</span></button>`).join("")}</div></div>
    <div class="card">
      <label class="field" style="margin-top:0"><span>${esc(t("d_title"))}</span><input class="input" id="dT" maxlength="80" value="${esc(d.title)}"></label>
      <label class="field"><span>${esc(t("d_subtitle"))}</span><input class="input" id="dS" maxlength="80" value="${esc(d.subtitle)}"></label>
      <label class="field"><span>${esc(t("d_phrase"))}</span><select class="input" id="dP">${PO.PHRASES.map((p) => `<option value="${p.id}"${p.id === d.phrase ? " selected" : ""}>${esc(L() === "ar" ? p.ar : p.en)}</option>`).join("")}<option value="custom"${d.phrase === "custom" ? " selected" : ""}>${esc(t("d_custom"))}</option></select></label>
      <div id="dC" class="${d.phrase === "custom" ? "" : "hidden"}">
        <label class="field"><span>${esc(t("d_customAr"))}</span><input class="input" id="dCa" maxlength="80" value="${esc(d.customAr)}" dir="rtl"></label>
        <label class="field"><span>${esc(t("d_customEn"))}</span><input class="input" id="dCe" maxlength="80" value="${esc(d.customEn)}" dir="ltr"></label></div>
      <div class="field"><span>${esc(t("d_languages"))}</span><div class="chips" id="dL">${[["both", "d_both"], ["ar", "d_ar"], ["en", "d_en"]].map(([v, k]) => `<button class="chip${d.languages === v ? " on" : ""}" data-v="${v}">${esc(t(k))}</button>`).join("")}</div></div>
      ${ev.logo ? `<div class="li" style="padding:14px 0 0;border:0;min-height:0"><span class="grow">${esc(t("d_logoPlate"))}</span>${swHtml("dPl", d.logoPlate)}</div>` : ""}
      <div class="li" style="padding:14px 0 0;border:0;min-height:0"><span class="grow"><span class="t">${esc(t("c_showDesign"))}</span><span class="s">${esc(Object.keys(ev.contact || {}).length ? t("c_showDesignSub") : t("c_lead"))}</span></span>${swHtml("dCt", d.contact !== false)}</div>
    </div>`;
  renderPreview();
  $("fmts").querySelectorAll("button").forEach((b) => b.onclick = () => { fmt = b.dataset.id; $("fmts").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); $("dlSt").textContent = PO.FORMATS[fmt].name[L()]; renderPreview(); });
  $("sws").querySelectorAll("button").forEach((b) => b.onclick = () => { $("sws").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); saveDesign({ template: b.dataset.id }); });
  for (const [id, k] of [["dT", "title"], ["dS", "subtitle"], ["dCa", "customAr"], ["dCe", "customEn"]]) $(id).oninput = () => saveDesign({ [k]: $(id).value.slice(0, 80) });
  $("dP").onchange = () => { $("dC").classList.toggle("hidden", $("dP").value !== "custom"); saveDesign({ phrase: $("dP").value }); };
  $("dL").querySelectorAll("button").forEach((b) => b.onclick = () => { $("dL").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); saveDesign({ languages: b.dataset.v }); });
  if ($("dPl")) $("dPl").onchange = () => saveDesign({ logoPlate: $("dPl").checked });
  $("dCt").onchange = () => saveDesign({ contact: $("dCt").checked });
  $("dl").onclick = async () => {
    const b = $("dl"); b.disabled = true; $("dlSt").textContent = t("d_rendering");
    try {
      posterSetup();
      const blob = await PO.png(fmt, ev.logo || null);
      const name = `talla-${(ev.name || "event").replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40)}-${fmt}.png`;
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch {} }
      else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
      $("dlSt").textContent = PO.FORMATS[fmt].name[L()];
    } catch { $("dlSt").textContent = t("d_failed"); }
    b.disabled = false;
  };
}

/* event settings */
function tabSettings() {
  $("tab").innerHTML = `
    <div class="sect" style="margin-top:0"><div class="label">${esc(t("es_details"))}</div><div class="card">
      <label class="field" style="margin-top:0"><span>${esc(t("n_name"))}</span><input class="input" id="sN" maxlength="80" value="${esc(ev.name)}"></label>
      <label class="field"><span>${esc(t("n_date"))}</span><input class="input" id="sD" type="date" value="${esc(ev.date || "")}"></label>
      <label class="field"><span>${esc(t("n_place"))}</span><input class="input" id="sP" maxlength="80" value="${esc(ev.sub || "")}"></label>
      <div class="field"><span>${esc(t("es_logo"))}</span><div class="logo-pick"><button class="logo-box" id="sLogoBox" type="button"></button>
        <div class="col" style="gap:6px"><button class="btn btn-line btn-sm" id="sLogo" type="button"></button><button class="textbtn" id="sLogoX" type="button">${esc(t("o_logoRemove"))}</button></div></div><p class="hint">${esc(t("es_logoSub"))}</p></div>
    </div></div>
    <div class="sect"><div class="label">${esc(t("es_guests"))}</div><div class="list">
      <label class="li"><span class="lic">${I.lock}</span><span class="grow"><span class="t">${esc(t("es_closed"))}</span><span class="s">${esc(t("es_closedSub"))}</span></span>${swHtml("sC", ev.closed)}</label>
      <label class="li"><span class="lic">${I.images}</span><span class="grow"><span class="t">${esc(t("es_group"))}</span><span class="s">${esc(t("es_groupSub"))}</span></span>${swHtml("sG", ev.group !== false)}</label>
      <label class="li"><span class="lic">${I.sparkle}</span><span class="grow"><span class="t">${esc(t("es_brand"))}</span></span>${swHtml("sB", ev.brand !== false)}</label>
    </div>
    <div class="card mt12"><label class="field" style="margin-top:0"><span>${esc(t("es_code"))}</span><input class="input" id="sK" maxlength="12" inputmode="numeric" autocomplete="off" placeholder="${esc(t("es_codePh"))}" value="${esc(ev.code || "")}"></label><p class="hint">${esc(t("es_codeSub"))}</p></div></div>
    <div id="sErr"></div>
    <button class="btn btn-gold btn-lg btn-block mt20" id="sSave">${esc(t("es_save"))}</button>
    <button class="btn btn-danger btn-block mt32" id="sDel">${I.trash.replace("<svg", '<svg class="ic"')}<span>${esc(t("es_delete"))}</span></button>`;
  let logo = ev.logo || "";
  const paint = () => {
    $("sLogoBox").className = "logo-box" + (logo ? " has" : "");
    $("sLogoBox").innerHTML = logo ? `<img src="${esc(logo)}" alt="">` : I.image;
    $("sLogo").textContent = t(logo ? "o_logoChange" : "o_logoBtn");
    $("sLogoX").classList.toggle("hidden", !logo);
  };
  paint();
  $("sLogo").onclick = $("sLogoBox").onclick = () => pickImage(async (f) => { try { logo = await logoData(f); paint(); } catch { toast(t("g_badImage")); } });
  $("sLogoX").onclick = () => { logo = ""; paint(); };
  $("sSave").onclick = async () => {
    const b = $("sSave"); b.disabled = true; $("sErr").innerHTML = "";
    try {
      const patch = { name: $("sN").value.trim() || ev.name, date: $("sD").value, sub: $("sP").value.trim(), closed: $("sC").checked, group: $("sG").checked, brand: $("sB").checked, code: $("sK").value.trim(), logo };
      // the QR picks up the new name and date unless the photographer wrote their own
      const d = design(), oldSub = [fmtDate(ev.date), ev.sub].filter(Boolean).join(" · ");
      if (ev.design && ev.design.title === ev.name) patch.design = { ...d, title: patch.name };
      if (ev.design && ev.design.subtitle === oldSub) patch.design = { ...(patch.design || d), subtitle: [fmtDate(patch.date), patch.sub].filter(Boolean).join(" · ") };
      const e2 = await S.update(ev, patch);
      ev = { ...ev, ...e2 }; events = (events || []).map((x) => x.id === ev.id ? { ...x, ...ev } : x);
      head(); toast(t("saved"));
    } catch (e) { if (authLost(e)) return backScreen(); $("sErr").innerHTML = errBox(e); }
    b.disabled = false;
  };
  $("sDel").onclick = async () => {
    if (!(await ask(t("es_deleteConfirm"), t("del"), true))) return;
    try { await S.remove(ev); events = (events || []).filter((x) => x.id !== ev.id); ev = null; location.hash = "#/"; }
    catch (e) { toast(errText(e)); }
  };
}

/* ───────── upload queue: analyse on the phone, store in the photographer's Drive.
   Waiting photos are also kept in this browser, so a closed app or a renewed sign-in picks up where it left off. ───────── */
const qdb = (() => {
  let p = null;
  const db = () => p || (p = new Promise((res, rej) => { const q = indexedDB.open("talla-queue", 1); q.onupgradeneeded = () => q.result.createObjectStore("q", { keyPath: "id" }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const x = d.transaction("q", mode); const r = fn(x.objectStore("q")); x.oncomplete = () => res(r && r.result); x.onerror = () => rej(x.error); }); };
  return {
    put: (it) => tx("readwrite", (s) => s.put(it)),
    del: (id) => tx("readwrite", (s) => s.delete(id)),
    all: () => tx("readonly", (s) => s.getAll()),
    clear: () => tx("readwrite", (s) => s.clear()),
  };
})();
let Q = [], qRunning = false, qPaused = false, wake = null, qStats = { n: 0, f: 0 };
const owner = () => (B.demo ? "demo" : (AU.account && AU.account.email) || "google");
const active = (x) => !["done", "fail"].includes(x.st);
async function queueBoot() {
  let saved = [];
  try { saved = (await qdb.all()) || []; } catch {}
  saved = saved.filter((x) => x.owner === owner() && x.blob);
  if (!saved.length) return;
  const known = new Set(Q.map((x) => x.id));
  for (const s of saved) if (!known.has(s.id)) Q.push({ id: s.id, ev: s.ev, pub: s.pub, name: s.name, file: s.blob, f: s.f || null, st: "wait" });
  toast(t("up_resumed", saved.length));
  qPaint(); runQueue();
}
function addFiles(list) {
  if (!ev) return;
  const files = [...list].filter((f) => !f.type || f.type.startsWith("image/"));
  if (!files.length) return;
  if (!Q.some(active)) { Q = []; qStats = { n: 0, f: 0 }; }
  for (const f of files) {
    const it = { id: TallaCloud.rid(12), ev: ev.id, pub: ev.pub, name: f.name || "photo.jpg", file: f, st: "wait" };
    Q.push(it);
    qdb.put({ id: it.id, owner: owner(), ev: it.ev, pub: it.pub, name: it.name, blob: f, at: Date.now() }).catch(() => {});
  }
  qPaint(); runQueue();
}
function qPaint() {
  if (!$("upBox")) { paintBanner(); return; }
  const done = Q.filter((x) => x.st === "done").length, fail = Q.filter((x) => x.st === "fail").length, act = Q.some(active);
  $("upBox").classList.toggle("hidden", !Q.length);
  $("upTitle").textContent = t("up_status", { a: done, b: Q.length });
  $("upBar").style.width = `${Q.length ? Math.round(((done + fail) / Q.length) * 100) : 0}%`;
  $("upNote").classList.toggle("hidden", !act);
  $("upRetry").classList.toggle("hidden", act || !fail);
  $("upClear").classList.toggle("hidden", act);
  const fin = !act && Q.length;
  $("upDone").classList.toggle("hidden", !fin);
  if (fin) { $("upDone").textContent = [qStats.n ? t("up_allDone", qStats.n, qStats.f) : "", fail ? t("up_failed", fail) : ""].filter(Boolean).join(" · "); $("upDone").className = "msg small " + (fail ? "err" : "ok"); }
  const label = (x) => x.st === "done" ? `${t("q_done")} · ${t("q_faces", x.faces)}` : t("q_" + x.st);
  $("queue").innerHTML = Q.slice(-60).reverse().map((x) => `<li class="q-${x.st}"><span class="q-name">${esc(x.name)}</span><span class="q-st">${esc(label(x))}</span></li>`).join("");
  if ($("stP") && ev) { $("stP").textContent = ev.photos || 0; $("stF").textContent = ev.faces || 0; }
  paintBanner();
}
function uploadBanner() { return `<div class="banner hidden" id="upBan"><span class="grow small" id="upBanT"></span><button class="btn btn-gold btn-sm" id="upBanB">${esc(t("up_resume"))}</button></div>`; }
function bindBanner() { const b = $("upBanB"); if (b) b.onclick = () => AU.signIn({ quiet: true, lang: L(), back: location.hash || "#/" }); paintBanner(); }
function paintBanner() { const b = $("upBan"); if (!b) return; b.classList.toggle("hidden", !qPaused); $("upBanT").textContent = t("up_paused"); }
async function lockScreen() { try { wake = await navigator.wakeLock?.request("screen"); } catch {} }
async function runQueue() {
  if (qRunning || !S) return; qRunning = true; qPaused = false;
  lockScreen();
  try { await F.start(); } catch { qRunning = false; return; }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const analyser = (async () => {
    for (;;) {
      if (qPaused) break;
      const x = Q.find((q) => q.st === "wait"); if (!x) break;
      while (Q.filter((q) => q.st === "ready").length >= 2 && !qPaused) await sleep(150);
      if (qPaused) break;
      x.st = "analyse"; qPaint();
      try { const p = await IM.prepare(x.file); x.prep = p; x.faces = p.faces.length; x.st = "ready"; }
      catch { x.st = "fail"; }
      qPaint();
    }
  })();
  const uploader = (async () => {
    for (;;) {
      if (qPaused) break;
      const x = Q.find((q) => q.st === "ready");
      if (!x) { if (!Q.some((q) => q.st === "wait" || q.st === "analyse")) break; await sleep(150); continue; }
      x.st = "upload"; qPaint();
      try {
        const p = x.prep, target = { id: x.ev, pub: x.pub };
        const r = await S.upload(target, { f: x.f, blob: p.blob, name: x.name.replace(/\.\w+$/, "") + ".jpg", w: p.w, h: p.h, faces: p.faces.map(({ b, s, q }) => ({ b, s, q })), desc: F.encode(p.faces.map((f) => f.d)) });
        x.st = "done"; x.f = r.f; x.prep = null; x.file = null; qStats.n++; qStats.f += x.faces;
        qdb.del(x.id).catch(() => {});
        const evx = (events || []).find((e) => e.id === x.ev);
        if (evx) { evx.photos = (evx.photos || 0) + 1; evx.faces = (evx.faces || 0) + x.faces; evx.cover = evx.cover || r.f; }
        if (ev && ev.id === x.ev) { if (ev !== evx) { ev.photos = (ev.photos || 0) + 1; ev.faces = (ev.faces || 0) + x.faces; } photos = null; }
      } catch (e) {
        if (e.f) { x.f = e.f; qdb.put({ id: x.id, owner: owner(), ev: x.ev, pub: x.pub, name: x.name, blob: x.file, f: e.f, at: Date.now() }).catch(() => {}); }
        if (authLost(e)) { x.st = "ready"; qPaused = true; }
        else { x.st = "fail"; }
      }
      qPaint();
    }
  })();
  await Promise.all([analyser, uploader]);
  if (qPaused) for (const x of Q) if (x.st === "analyse") x.st = "wait";
  qRunning = false; try { await wake?.release(); } catch {} wake = null;
  qPaint();
}
addEventListener("beforeunload", (e) => { if (Q.some((x) => active(x) && x.st !== "wait")) { e.preventDefault(); e.returnValue = t("up_leave"); return t("up_leave"); } });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && qRunning) lockScreen(); });

/* ───────── start ───────── */
/* delete the account: Talla keeps nothing on a server, so this removes the studio folder from their Drive and everything on this phone */
function deleteAccount() {
  const sh = sheet(`<h2 class="disp">${esc(t("me_del"))}</h2><p class="muted mt8">${esc(tg("me_delConfirm"))}</p>
    <button class="btn btn-danger btn-lg btn-block mt20" id="dGo">${esc(t("me_delGo"))}</button><button class="btn btn-glass btn-block mt8" id="dNo">${esc(t("cancel"))}</button>`);
  sh.querySelector("#dNo").onclick = closeSheet;
  sh.querySelector("#dGo").onclick = async () => {
    const b = sh.querySelector("#dGo"); b.disabled = true;
    try { await S.d.trash(await S.root()); }
    catch (e) { if (!authLost(e)) { b.disabled = false; return toast(errText(e)); } }
    try { await AU.signOut(); } catch {}
    Object.keys(localStorage).filter((k) => k.startsWith("talla:") && k !== "talla:lang").forEach((k) => localStorage.removeItem(k));
    if (isNative) NA.apple.forget();
    try { await qdb.clear(); } catch {}
    closeSheet(); B.setMode(""); S = null; profile = null; events = null;
    toast(t("me_deleted")); location.hash = "#/"; welcome();
  };
}
/* App Store screenshots: the build machine opens the app on one screen with a sample studio */
async function shotScreen(shot) {
  if (shot === "welcome") { B.setMode(""); return welcome(); }
  const ar = L() === "ar", studio = ar ? "استوديو لمسة" : "Lamsa Studio";
  B.setMode("demo"); S = B.studio();
  profile = await S.profile();
  if (profile.onboarded && profile.studio !== studio) { await B.endDemo(); B.setMode("demo"); S = B.studio(); profile = await S.profile(); }
  if (!profile.onboarded) profile = await S.saveProfile({ studio, onboarded: true, plan: "trial", trialStart: Date.now(), contact: { instagram: "lamsa.studio" } });
  let list = await S.events();
  if (!list.length) {
    for (const e of ar ? [["زفاف سارة وفهد", "2026-12-24", "قاعة الياسمين، الرياض"], ["حفل تخرج دفعة 2026", "2026-12-18", "جدة"]] : [["Sara & Fahad's Wedding", "2026-12-24", "Al Yasmin Hall, Riyadh"], ["Class of 2026 Graduation", "2026-12-18", "Jeddah"]])
      await S.create({ name: e[0], date: e[1], sub: e[2], studio: profile.studio, logo: "", contact: profile.contact });
    list = await S.events();
  }
  const first = list.find((e) => /سارة|Sara/.test(e.name)) || list[0];
  location.hash = { home: "#/", event: "#/e/" + first.id + "/overview", poster: "#/e/" + first.id + "/qr", plans: "#/plans" }[shot] || "#/";
  return enter();
}
async function boot() {
  tallaLang.init();
  const shot = isNative ? await NA.ready : null;
  if (shot) { tallaLang.set(shot.lang); await loadArt(); return shotScreen(shot.shot); }
  const ret = AU.takeRedirect();
  await loadArt();
  const firstRun = !store.get("talla:lang");
  if (!sessionStorage.getItem("talla:splash") && !ret) { sessionStorage.setItem("talla:splash", "1"); await splash(); }
  if (firstRun && !ret) return langScreen();
  if (ret) {
    if (!ret.ok) return welcome({ text: t(ret.error === "denied" ? "w_denied" : "e_generic") });
    if (!ret.drive) { B.setMode("google"); return scopeScreen(); }
    B.setMode("google");
  }
  if (!B.mode) return isNative && NA.apple.account ? driveScreen() : welcome();
  if (B.mode === "google" && !AU.valid()) return AU.known ? backScreen() : welcome();
  enter();
}
if (!isNative && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
boot();
}
