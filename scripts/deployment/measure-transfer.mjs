#!/usr/bin/env node
// Measures what a browser actually downloads from a running JACKETEK server (headless Chrome / Edge, throwaway
// profile): bytes on the wire per page journey, first visit and repeat visit (browser cache kept), by resource
// type, plus the largest resources. Read-only: nothing is ordered, no account is created.
//
//   node scripts/deployment/measure-transfer.mjs [baseUrl=http://localhost:8787] [out.json]
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [BASE = "http://localhost:8787", OUT] = process.argv.slice(2);
const exe = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find(existsSync);
if (!exe) throw new Error("No Chrome / Edge found.");
const profile = mkdtempSync(join(tmpdir(), "jk-transfer-"));
const port = 9533;
const browser = spawn(exe, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1440,900", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "about:blank"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 60 && !ws; i++) {
  try {
    const p = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
    if (p) ws = new WebSocket(p.webSocketDebuggerUrl);
  } catch { /* starting */ }
  if (!ws) await sleep(300);
}
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pend = new Map();
let reqs = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === "Network.responseReceived") {
    const r = reqs.get(m.params.requestId) ?? {};
    reqs.set(m.params.requestId, { ...r, url: m.params.response.url, status: m.params.response.status, type: m.params.type, cached: m.params.response.fromDiskCache || m.params.response.fromMemoryCache });
  }
  if (m.method === "Network.loadingFinished") {
    const r = reqs.get(m.params.requestId) ?? {};
    reqs.set(m.params.requestId, { ...r, bytes: m.params.encodedDataLength });
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send("Network.enable");
await send("Page.enable");
await send("Runtime.enable");

async function journey(name, steps) {
  reqs = new Map();
  for (const s of steps) await s();
  await sleep(1500);
  const list = [...reqs.values()].filter((r) => r.url && !r.url.startsWith("data:"));
  const byType = {};
  for (const r of list) byType[r.type ?? "Other"] = (byType[r.type ?? "Other"] ?? 0) + (r.bytes ?? 0);
  const total = list.reduce((s, r) => s + (r.bytes ?? 0), 0);
  const top = list.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0)).slice(0, 8).map((r) => ({ path: new URL(r.url).pathname, status: r.status, KB: Math.round((r.bytes ?? 0) / 1024) }));
  const row = { journey: name, requests: list.length, MB: +(total / 1048576).toFixed(2), byTypeKB: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, Math.round(v / 1024)])), top };
  console.log(`${name}: ${row.MB} MB in ${row.requests} requests`, JSON.stringify(row.byTypeKB));
  return row;
}
const go = (path, wait = 6000) => async () => { await send("Page.navigate", { url: `${BASE}${path}` }); await sleep(wait); };
const waitFor = (sel, ms = 30000) => async () => { for (let t = 0; t < ms; t += 250) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return; await sleep(250); } };
const openLibrary = async () => {
  // the embroidery step with the library picker: thumbnails as a customer browses them
  await ev(`(() => { const b = [...document.querySelectorAll(".jk-stepmap__step")].filter((x) => x.offsetParent); b[4]?.click(); return true; })()`);
  await sleep(4000);
  await ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.offsetParent && /library|المكتبة/i.test(x.textContent)); b?.click(); return !!b; })()`);
  await sleep(5000);
};

const results = [];
results.push(await journey("A. homepage, first visit", [go("/", 9000)]));
results.push(await journey("B. configurator (Design), first visit after homepage", [go("/design", 2000), waitFor("canvas"), async () => sleep(8000)]));
results.push(await journey("C. embroidery step + library browsing", [openLibrary]));
results.push(await journey("D. returning visitor: homepage + Design (cache kept)", [go("/", 6000), go("/design", 2000), waitFor("canvas"), async () => sleep(6000)]));
await send("Network.clearBrowserCache");
results.push(await journey("E. configurator directly, empty cache", [go("/design", 2000), waitFor("canvas"), async () => sleep(8000)]));
if (OUT) writeFileSync(OUT, JSON.stringify({ base: BASE, measuredAt: new Date().toISOString(), results }, null, 1));
ws.close();
browser.kill();
await sleep(400);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* locked */ }
