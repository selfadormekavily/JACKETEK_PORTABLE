#!/usr/bin/env node
// QA — sizing room (Review step): size chart + "Find your size", in the REAL configurator
// (headless Chrome / Edge, throwaway profile). English + Iraqi Arabic, desktop 1440 + mobile 390.
// Checks: chart values = generated registry subset, unit switch, calculator result + mandatory warning,
// no automatic size selection, explicit "Select size", persistence of the chosen size across a reload
// (saved draft) and into the cart. Measurement guides on the 3D jacket (shown by default on every visit to Review),
// Hide / Show, A–D / all, row ↔ guide linking, values = chart for S–XL, never changing the size, controls
// clear of Back / Next and the support button. Nothing is ordered; the server database is not touched.
//
//   node scripts/qa/sizing-room.mjs <siteUrl> <outDir>
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [BASE = "http://localhost:5173", OUT = "dev-output/qa-sizing"] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const SYS = JSON.parse(readFileSync("src/features/sizing/sizeSystem.generated.json", "utf8"));
const GARMENT = { colours: { body: "fabric-black", sleeves: "leather-burgundy", trim: "fabric-black" }, materials: { body: "felt", sleeves: "leather" }, buttons: "gunmetal", zipper: false, embroidery: [], size: null, fit: "relaxed" };
const exe = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const profile = mkdtempSync(join(tmpdir(), "jk-qa-sizing-"));
const port = 9497;
const browser = spawn(exe, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1440,900", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars", "about:blank"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 60 && !ws; i++) { try { const p = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch { /* starting */ } if (!ws) await sleep(300); }
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); const errors = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(`${r.result.exceptionDetails.exception?.description ?? "eval failed"}\n  in: ${expr.slice(0, 160)}`); return r.result?.result?.value; };
const log = [];
const step = (msg, v) => { log.push({ step: msg, result: v }); console.log(msg, v === undefined ? "" : JSON.stringify(v)); if (v === false || v === null || v === undefined) throw new Error(`QA step failed: ${msg}`); };
const shotOf = async (name, selector) => {
  const box = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: "start" }); window.scrollBy(0, -16); return true; })()`);
  await sleep(500);
  const r = await ev(`(() => { const a = document.querySelector('[data-testid="size-chart"]').getBoundingClientRect(); const b = document.querySelector('[data-testid="find-your-size"]').getBoundingClientRect(); return { x: Math.min(a.left, b.left), y: a.top, w: Math.max(a.right, b.right) - Math.min(a.left, b.left), h: b.bottom - a.top }; })()`);
  const s = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: Math.max(0, r.x - 12), y: Math.max(0, r.y - 12 + (await ev("window.scrollY"))), width: r.w + 24, height: r.h + 24, scale: 1 } });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(s.result.data, "base64"));
  return box;
};
const seed = (cfg) => `new Promise((res, rej) => { const q = indexedDB.open("jacketek", 1); q.onupgradeneeded = () => q.result.createObjectStore("drafts"); q.onerror = () => rej(q.error);
  q.onsuccess = () => { const tx = q.result.transaction("drafts", "readwrite"); tx.objectStore("drafts").put({ version: 2, savedAt: Date.now(), config: ${JSON.stringify(cfg)}, step: "review" }, "design-draft-v2"); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }; })`;
const readDraft = () => ev(`new Promise((res) => { const q = indexedDB.open("jacketek", 1); q.onsuccess = () => { const g = q.result.transaction("drafts").objectStore("drafts").get("design-draft-v2"); g.onsuccess = () => res(g.result); }; })`);
const setInput = (testid, value) => ev(`(() => { const el = document.querySelector('[data-testid="${testid}"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
const click = (sel) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
const viewShot = async (name) => {
  const s = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(s.result.data, "base64"));
};
const tags = () => ev(`Object.fromEntries(["A","B","C","D"].map((k) => { const el = document.querySelector('[data-testid="measure-tag-' + k + '"]'); return [k, el ? { text: el.textContent.trim(), state: el.dataset.state } : null]; }))`);
const KEYS = { A: "chestCircumference", B: "acrossShoulder", C: "hpsLength", D: "sleeveLength" };
const tagsMatch = (t, size, unit = "cm") => Object.entries(KEYS).every(([k, key]) => t[k] && t[k].text.includes(`${unit === "cm" ? fmtCm(SYS.chart[size][key]) : (Math.round((SYS.chart[size][key] / 2.54) * 10) / 10).toFixed(1)} ${unit}`));
const fmtCm = (cm) => { const h = Math.round(cm * 2) / 2; return Number.isInteger(h) ? String(h) : h.toFixed(1); };
const overlapsUi = () => ev(`(() => { const r = (el) => el && el.getBoundingClientRect(); const hit = (a, b) => a && b && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const ctl = [...document.querySelectorAll('[data-testid="measure-controls"] button')].map(r); const bar = r(document.querySelector(".jk-stepbar")); const fab = r(document.querySelector(".jk-support-fab"));
  return { bar: ctl.some((c) => hit(c, bar)), fab: ctl.some((c) => hit(c, fab)), inView: ctl.every((c) => c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight) }; })()`);
const waitFor = async (sel, ms = 20000) => { for (let t = 0; t < ms; t += 250) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(250); } return false; };

process.on("exit", () => { try { browser.kill(); } catch { /* gone */ } });
await send("Runtime.enable"); await send("Page.enable"); await send("Emulation.setFocusEmulationEnabled", { enabled: true });
const fmt = (cm) => { const h = Math.round(cm * 2) / 2; return Number.isInteger(h) ? String(h) : h.toFixed(1); };

let t;
for (const [locale, w, h, mobile] of [["en", 1440, 900, false], ["ar-IQ", 1440, 900, false], ["en", 820, 1180, true], ["ar-IQ", 820, 1180, true], ["en", 390, 844, true], ["ar-IQ", 390, 844, true]]) {
  const tag = `${locale}-${w >= 1024 ? "desktop" : w >= 600 ? "tablet" : "mobile"}`;
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send("Page.navigate", { url: `${BASE}/` });
  await sleep(2000);
  await ev(`localStorage.setItem("jacketek.locale", ${JSON.stringify(locale)}); localStorage.setItem("jacketek.gestureHint.v1","1"); localStorage.removeItem("jacketek.cart.v1"); true`);
  step(`${tag}: seed a design on the Review step, no size`, await ev(seed(GARMENT)));
  await send("Page.navigate", { url: `${BASE}/design` });
  step(`${tag}: sizing room rendered`, await waitFor('[data-testid="find-your-size"]', 30000));
  await sleep(1200);
  step(`${tag}: page direction`, await ev(`document.documentElement.dir || "ltr"`));
  const cells = await ev(`[...document.querySelectorAll('[data-testid="size-chart"] tbody tr')].slice(0, 4).map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent.trim()))`);
  const expect = ["chestCircumference", "acrossShoulder", "hpsLength", "sleeveLength"].map((k) => SYS.sizes.map((s) => fmt(SYS.chart[s][k])));
  step(`${tag}: chart = sizing registry`, JSON.stringify(cells) === JSON.stringify(expect) ? cells : false);
  const layout = await ev(`(() => { const chart = document.querySelector('[data-testid="size-chart"]'); const tab = chart.querySelector("table").getBoundingClientRect(); const fys = document.querySelector('[data-testid="find-your-size"]').getBoundingClientRect();
    const clipped = [...chart.querySelectorAll("th, td")].filter((c) => c.scrollWidth > c.clientWidth + 1).length;
    const wrap = chart.querySelector("table").parentElement;
    return { staticIllustration: chart.querySelectorAll("figure, svg").length, order: tab.bottom <= fys.top, tableW: Math.round(tab.width), pageOverflow: document.documentElement.scrollWidth - window.innerWidth, tableScroll: wrap.scrollWidth - wrap.clientWidth, clipped }; })()`);
  step(`${tag}: no static illustration; chart → finder, no overflow`, layout.staticIllustration === 0 && layout.order && layout.pageOverflow <= 0 && layout.tableScroll <= 0 && layout.clipped === 0 ? layout : (console.log(layout), false));
  // measurement guides on the 3D jacket
  await ev("window.scrollTo(0, 0)");
  const LABEL = locale === "ar-IQ" ? { hide: "إخفاء القياسات", show: "إظهار القياسات" } : { hide: "Hide measurements", show: "Show measurements" };
  const toggle = () => ev(`(() => { const b = document.querySelector('[data-testid="measure-toggle"]'); return b && { pressed: b.getAttribute("aria-pressed"), label: b.textContent.trim() }; })()`);
  step(`${tag}: entering Review → guides ON by default`, await waitFor('[data-testid="measure-overlay"]', 5000));
  step(`${tag}: initial button = ${LABEL.hide}`, await toggle().then((b) => (b?.pressed === "true" && b.label === LABEL.hide ? b.label : (console.log(b), false))));
  await sleep(1800);
  await viewShot(`${tag}-m0-default`);
  await click('[data-testid="measure-toggle"]');
  await sleep(500);
  step(`${tag}: Hide → guides gone`, await ev(`!document.querySelector('[data-testid="measure-overlay"]')`));
  step(`${tag}: button = ${LABEL.show}`, await toggle().then((b) => (b?.pressed === "false" && b.label === LABEL.show ? b.label : (console.log(b), false))));
  await viewShot(`${tag}-m0-hidden`);
  await click('[data-testid="measure-toggle"]');
  step(`${tag}: Show → guides back`, await waitFor('[data-testid="measure-overlay"]', 5000) && (await toggle()).label === LABEL.hide);
  await sleep(1800);
  let t = await tags();
  step(`${tag}: no size yet → M values, marked`, tagsMatch(t, "M") && Object.values(t).every((x) => x.text.includes("M")) ? t.A.text : (console.log(t), false));
  step(`${tag}: controls clear of Back/Next + support, in view`, await overlapsUi().then((o) => (!o.bar && !o.fab && o.inView ? o : (console.log(o), false))));
  await viewShot(`${tag}-m1-all`);
  for (const k of ["A", "B", "C", "D"]) {
    await click(`[data-testid="measure-pick-${k}"]`);
    await sleep(k === "D" || k === "A" ? 2200 : 900);
    t = await tags();
    const row = await ev(`document.querySelector('[data-testid="size-row-${k}"]').dataset.active === "true"`);
    step(`${tag}: pick ${k} → emphasised, row lit`, t[k].state === "on" && Object.entries(t).every(([j, x]) => j === k || x.state === "dim") && row ? t[k].text : (console.log(t, row), false));
    await viewShot(`${tag}-m2-${k}`);
  }
  await click('[data-testid="measure-pick-all"]');
  await sleep(1800);
  t = await tags();
  step(`${tag}: Show all`, Object.values(t).every((x) => x.state === "all") ? "all" : false);
  // marker → table row; row (keyboard focus) → marker
  await click('[data-testid="measure-tag-B"]');
  await sleep(300);
  step(`${tag}: marker B → row B lit`, await ev(`document.querySelector('[data-testid="size-row-B"]').dataset.active === "true" && document.querySelector('[data-testid="size-row-show-B"]').getAttribute("aria-pressed") === "true"`));
  await click('[data-testid="measure-pick-all"]');
  await ev(`document.querySelector('[data-testid="size-row-show-C"]').focus({ preventScroll: true }); true`);
  await sleep(300);
  step(`${tag}: row C focused → guide C emphasised`, (await tags()).C.state === "on" ? "on" : false);
  await ev(`document.activeElement.blur(); true`);
  step(`${tag}: guides did not choose a size`, (await readDraft())?.config?.size === null ? "still null" : false);
  await click('[data-testid="measure-toggle"]');
  await sleep(400);
  step(`${tag}: hidden for the rest of this visit`, await ev(`!document.querySelector('[data-testid="measure-overlay"]')`) && (await toggle()).label === LABEL.show);
  // leave Review and come back: a fresh visit shows the guides again (the hidden state is not kept)
  await click(".jk-stepbar__back");
  await sleep(1200);
  step(`${tag}: left Review → no guides`, await ev(`!document.querySelector('[data-testid="measure-overlay"]') && !document.querySelector('[data-testid="measure-toggle"]')`));
  // back to Review by its step-map dot (the last step; whichever map is shown on this layout)
  await ev(`(() => { const b = [...document.querySelectorAll(".jk-stepmap")].find((m) => m.offsetParent)?.querySelectorAll(".jk-stepmap__step"); b[b.length - 1].click(); return true; })()`);
  step(`${tag}: re-entered Review → guides ON again`, await waitFor('[data-testid="measure-overlay"]', 8000) && (await toggle()).label === LABEL.hide);
  await waitFor('[data-testid="find-your-size"]', 8000);
  await sleep(800);
  step(`${tag}: no size chosen yet`, (await readDraft())?.config?.size === null ? "null" : false);
  await shotOf(`${tag}-1-chart`, '[data-testid="size-chart"]');
  if (!mobile && locale === "en") {
    await click('[data-testid="size-chart"] [role="radio"]:last-child');
    await sleep(300);
    const inch = await ev(`document.querySelector('[data-testid="size-chart"] tbody td').textContent.trim()`);
    step("inches: S chest", inch === (Math.round((SYS.chart.S.chestCircumference / 2.54) * 10) / 10).toFixed(1) ? inch : false);
    await click('[data-testid="size-chart"] [role="radio"]:first-child');
  }
  // calculator: a boundary case (shows two sizes) with Arabic-Indic digits in Arabic
  const ar = locale === "ar-IQ";
  await setInput("sizing-height", ar ? "١٧٨" : "178");
  await setInput("sizing-weight", ar ? "٧٨" : "78");
  await click('[data-testid="sizing-submit"]');
  step(`${tag}: result shown`, await waitFor('[data-testid="sizing-result"]', 5000));
  const res = await ev(`({ size: document.querySelector('[data-testid="sizing-recommended"]').textContent, warning: document.querySelector('[data-testid="sizing-warning"]').textContent })`);
  step(`${tag}: recommended`, res.size);
  step(`${tag}: mandatory warning`, (ar ? res.warning === "ننصحك تراجع جدول القياسات بدقة قبل تثبّت قياسك، لأن الطول والوزن وحدهم ما يضمنون القياس المثالي." : res.warning === "Please review the Size Chart carefully before confirming your size. Height and weight alone cannot guarantee a perfect fit.") ? "exact" : false);
  step(`${tag}: calculator did NOT choose a size`, (await readDraft())?.config?.size === null ? "still null" : false);
  await shotOf(`${tag}-2-result`, '[data-testid="find-your-size"]');
  // measured chest → clear answer, then the explicit selection
  await setInput("sizing-chest", "99");
  await click('[data-testid="sizing-submit"]');
  await sleep(400);
  const chosen = await ev(`document.querySelector('[data-testid="sizing-recommended"]').textContent`);
  step(`${tag}: chest 99 cm → `, chosen === "M" ? "M" : false);
  await click(`[data-testid="sizing-use-M"]`);
  await sleep(1500);
  step(`${tag}: selected by the customer`, await waitFor('[data-testid="sizing-selected-M"]', 3000));
  step(`${tag}: size control shows M`, await ev(`[...document.querySelectorAll('[role="radio"][aria-checked="true"]')].some((b) => b.textContent.trim() === "M")`));
  step(`${tag}: chart column highlighted`, await ev(`document.querySelector('[data-testid="size-chart"] th[aria-current="true"]')?.textContent.trim()`));
  await shotOf(`${tag}-3-selected`, '[data-testid="find-your-size"]');
  // size switching with the guides on: the values follow the size the customer picks (never the reverse)
  await ev("window.scrollTo(0, 0)");
  step(`${tag}: guides still on`, await waitFor('[data-testid="measure-overlay"]', 3000));
  for (const sz of ["S", "L", "XL", "M"]) {
    await ev(`(() => { const b = [...document.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === ${JSON.stringify(sz)} && !x.closest('[data-testid="measure-controls"]')); b.click(); return true; })()`);
    await sleep(700);
    t = await tags();
    step(`${tag}: size ${sz} → guide values = chart ${sz}`, tagsMatch(t, sz) && !t.A.text.includes("size M") && !t.A.text.includes("قياس M") ? t.A.text : (console.log(t), false));
    for (let i = 0; i < 16 && (await readDraft())?.config?.size !== sz; i++) await sleep(250);
    step(`${tag}: saved size is ${sz} (the overlay never changes it)`, (await readDraft())?.config?.size === sz ? sz : false);
    if (sz === "XL") await viewShot(`${tag}-m3-XL`);
  }
  if (!mobile && locale === "en") {
    await click('[data-testid="size-chart"] [role="radio"]:last-child');
    await sleep(500);
    t = await tags();
    step("inches: guides follow the chart unit", tagsMatch(t, "M", "in") ? t.A.text : (console.log(t), false));
    await click('[data-testid="size-chart"] [role="radio"]:first-child');
  }
  // persistence: the draft (also what the login redirect restores) keeps the size
  for (let t = 0; t < 20 && (await readDraft())?.config?.size !== "M"; t++) await sleep(250);
  step(`${tag}: saved design keeps size`, (await readDraft())?.config?.size);
  await send("Page.reload");
  step(`${tag}: after reload`, await waitFor('[data-testid="size-chart"] th[aria-current="true"]', 30000) && (await ev(`document.querySelector('[data-testid="size-chart"] th[aria-current="true"]').textContent.trim()`)));
  await sleep(1500);
  step(`${tag}: after reload guides ON by default`, await waitFor('[data-testid="measure-overlay"]', 5000) && (await toggle()).label === LABEL.hide);
  await sleep(500);
  t = await tags();
  step(`${tag}: after reload guides = chart M`, tagsMatch(t, "M") ? t.A.text : (console.log(t), false));
}
// manual choice without the calculator (desktop EN) + cart
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await ev(`localStorage.setItem("jacketek.locale","en"); true`);
await ev(seed(GARMENT));
await send("Page.navigate", { url: `${BASE}/design` });
await waitFor('[data-testid="find-your-size"]', 30000);
await sleep(1200);
step("manual: choose XL in the size control", await ev(`(() => { const b = [...document.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === "XL"); b?.click(); return !!b; })()`));
await sleep(800);
step("manual: no XS / XXL offered", await ev(`![...document.querySelectorAll('[role="radio"]')].some((x) => ["XS", "XXL"].includes(x.textContent.trim()))`));
const added = await ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.offsetParent && /add to cart/i.test(x.textContent)); b?.click(); return !!b; })()`);
step("add to cart", added);
await sleep(2500);
const landed = await ev("location.pathname + location.search");
step("after Add to cart", landed);
if (landed.startsWith("/auth")) {
  // not signed in: the login redirect keeps the design (with its size) for after sign-in
  step("login redirect keeps the saved design size", (await readDraft())?.config?.size === "XL" ? "XL" : false);
  step("login redirect returns to the cart with the add-to-cart intent", /returnTo=(%2F|\/)cart/.test(landed) && /intent=add-to-cart/.test(landed));
} else {
  await send("Page.navigate", { url: `${BASE}/cart` });
  await sleep(3500);
  step("cart shows size XL", await ev(`/Size\\s*XL/.test(document.body.innerText)`));
}
writeFileSync(join(OUT, "qa-log.json"), JSON.stringify({ base: BASE, log, errors }, null, 1));
console.log(errors.length ? `PAGE ERRORS: ${errors.length}\n${errors.slice(0, 3).join("\n")}` : "no page errors");
ws.close(); browser.kill();
await sleep(500);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* locked */ }
