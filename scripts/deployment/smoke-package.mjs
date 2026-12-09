#!/usr/bin/env node
// Runs the CLEAN deployment package (deployment-package/app) on its own — never the project folder — with an
// empty temporary DATA_DIR and the embroidery library mounted as an external volume, then exercises the live
// paths: website files, 3D model, library, sizing data, an order with its cash deposit, the order's owner view,
// admin sign-in + orders + payment ledger + legacy production PDF, support, and (web profile) the clean
// refusal of server-side Tech Pack generation. The temporary data is deleted afterwards.
//
//   node scripts/deployment/smoke-package.mjs [--package deployment-package] [--keep-running]
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const at = args.indexOf("--package");
const PKG = resolve(ROOT, at >= 0 ? args[at + 1] : "deployment-package");
const APP = join(PKG, "app");
if (!existsSync(join(APP, "node_modules/esbuild"))) throw new Error("Install the package first: npm run package:production -- --install");
const manifest = JSON.parse(readFileSync(join(PKG, "MANIFEST.json"), "utf8"));

const port = await new Promise((ok) => { const s = createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
const DATA = mkdtempSync(join(tmpdir(), "jk-package-smoke-"));
const ADMIN_KEY = "smoke-test-admin-key-0123456789";
const t0 = performance.now();
const child = spawn(process.execPath, ["server/index.mjs"], {
  cwd: APP,
  // only what a production host would set (no .env file exists in the package)
  env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, PORT: String(port), DATA_DIR: DATA, ADMIN_KEY, NODE_ENV: "production",
    EMBROIDERY_LIBRARY_DIR: process.env.EMBROIDERY_LIBRARY_DIR || join(ROOT, "runtime-assets/embroidery-library"), EMBROIDERY_LAYERS_DIR: process.env.EMBROIDERY_LAYERS_DIR || join(ROOT, "embroidery-library-layers"),
    EMBROIDERY_DISPLAY_DIR: join(ROOT, "runtime-assets/embroidery-library-display"), HOST: "127.0.0.1",
    BOOK_CENTER_CASHIER_PIN: "246810", PAYMENT_CODE_SECRET: "smoke-payment-secret-0123456789abcdef" },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (d) => (log += d));
child.stderr.on("data", (d) => (log += d));
const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 100 && !log.includes("JACKETEK server on"); i++) await new Promise((r) => setTimeout(r, 100));
if (!log.includes("JACKETEK server on")) throw new Error(`server did not start:\n${log}`);
const startupMs = Math.round(performance.now() - t0);

const results = [];
let failed = 0;
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const req = async (path, { method = "GET", body, headers = {} } = {}) => {
  const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
};

try {
  check("server starts from the package", true, `${startupMs} ms`);
  const home = await req("/", { headers: { "Accept-Encoding": "br" } });
  check("homepage", home.status === 200 && home.headers.get("content-encoding") === "br");
  check("client route /design → app shell", (await req("/design")).status === 200);
  check("health endpoint", (await req("/api/health")).data?.ok === true);
  // the model the site loads (MODEL_ASSETS) — the optimized, content-hashed web copy
  const models = manifest.models ?? [];
  const glbPath = models.map((m) => `/${String(m.path ?? m).replace(/^dist\//, "")}`).find((p) => p.endsWith(".glb")) ?? "/models/fidelio_varsity_v09.web-8ba4dd4524.glb";
  const glb = await req(glbPath);
  check("3D jacket model (web copy)", glb.status === 200 && glb.data.length > 1e6 && glb.data.length < 4e6, `${glbPath} ${(glb.data.length / 1048576).toFixed(2)} MB`);
  check("3D model cached as immutable", glb.headers.get("cache-control")?.includes("immutable"));
  check("3D model revalidation → 304", (await req(glbPath, { headers: { "If-None-Match": glb.headers.get("etag") } })).status === 304);
  check("3D master model not shipped", (await req("/models/fidelio_varsity_v09.glb")).status === 404);
  check("missing static file → 404 (not the app page)", (await req("/assets/does-not-exist-123.js")).status === 404);
  const absent = async (path) => (await req(path)).status === 404;
  check("legacy models not shipped", await absent("/models/fidelio%20jacket_REALISM_PHASE2B.glb"));
  const lib = await req("/embroidery-library/library.json");
  const design = lib.data.designs?.[0];
  check("embroidery library index", lib.status === 200 && lib.data.designs?.length > 1000, `${lib.data.designs?.length} designs`);
  check("library thumbnail", (await req(design.thumbnail)).status === 200);
  check("library master artwork", (await req(design.asset)).status === 200);
  const big = lib.data.designs.find((d) => Math.max(d.width, d.height) > 1024) ?? design;
  const display = await req(big.asset.replace(/full\.[a-z]+$/, "display.webp"));
  check("library display copy", display.status === 200 && display.data.length > 0, `${(display.data.length / 1024).toFixed(0)} KB vs master ${((await req(big.asset)).data.length / 1024).toFixed(0)} KB`);
  check("display copy of an unknown design → 404", (await req("/embroidery-library/assets/not-a-design/display.webp")).status === 404);
  check("library traversal refused", (await req("/embroidery-library/..%2f..%2fpackage.json")).status === 404);
  check("embroidery font", (await req("/fonts/embroidery/tajawal.ttf")).status === 200);
  const jsFiles = [...String(home.data.length ? (await req("/")).data : "").matchAll(/\/assets\/[^"]+\.js/g)].map((m) => m[0]);
  check("hashed bundles immutable", (await req(jsFiles[0])).headers.get("cache-control")?.includes("immutable"));
  check("no source maps served", await absent(`${jsFiles[0]}.map`));
  check("private files not served", (await absent("/server-data/jacketek.db")) && (await absent("/.env.example")) && (await absent("/package.json")));

  // an order with a cash deposit (the server prices it and validates it with the shared TypeScript via esbuild)
  const cfg = { colours: { body: "fabric-dark-navy", sleeves: "leather-soya-milk", trim: "fabric-dark-navy" }, materials: { body: "felt", sleeves: "leather" }, buttons: "silver", zipper: false, size: "M", fit: "regular",
    embroidery: [{ id: "t1", kind: "text", text: "SAMI", placement: "leftSleeveMiddle", offset: [0, 0], rotation: 0, scale: 1, style: "satin", thread: "ivory", image: null }] };
  const order = await req("/api/orders", { method: "POST", body: {
    items: [{ productId: "graduation-jacket", productName: "Graduation Jacket", size: "M", quantity: 1, unitPrice: 1, lineTotal: 1, customization: cfg }],
    customer: { fullName: "Package Smoke", phone: "0770 123 4567", phoneAlt: "+9647801234567" }, delivery: { city: "Baghdad", area: "Hay Al-Jamia", address: "Street 1", notes: "" },
    payment: { method: "CASH_PAYMENT_POINT" } } });
  const id = order.data.order?.id ?? order.data.id;
  check("order placed (pricing + validation in the package)", order.status === 201 && id, order.status === 201 ? `${id}` : `HTTP ${order.status} ${JSON.stringify(order.data).slice(0, 200)}`);
  const owner = order.headers.get("set-cookie")?.split(";")[0];
  const mine = await req(`/api/orders/${id}`, { headers: { Cookie: owner } });
  check("order owner view + payment QR", mine.status === 200 && JSON.stringify(mine.data).includes("CASH_PAYMENT_POINT"));
  const s = await req("/api/orders", { method: "POST", body: { items: [{ productId: "graduation-jacket", size: "XXL", quantity: 1, customization: { ...cfg, size: "XXL" } }], customer: { fullName: "X", phone: "0770 123 4567", phoneAlt: "+9647801234567" }, delivery: { city: "Baghdad", area: "A", address: "B" }, payment: { method: "CASH_PAYMENT_POINT" } } });
  check("sizing: legacy size XXL refused by the server", s.status === 400);

  const login = await req("/api/admin/login", { method: "POST", body: { key: ADMIN_KEY }, headers: { "X-Jacketek-Admin": "1" } });
  const admin = { Cookie: login.headers.get("set-cookie")?.split(";")[0], "X-Jacketek-Admin": "1" };
  check("admin sign-in", login.status === 200);
  check("admin order list", (await req("/api/admin/orders", { headers: admin })).data.orders?.some((o) => o.id === id));
  check("admin payment ledger", (await req(`/api/admin/orders/${id}/payment`, { headers: admin })).status === 200);
  const pdf = await req(`/api/admin/orders/${id}/production-pdf`, { method: "POST", headers: admin, body: {} });
  check("admin legacy production PDF (headless Chrome + production-drawing)", pdf.status === 200 || pdf.status === 201, `HTTP ${pdf.status}${pdf.status >= 400 ? ` ${JSON.stringify(pdf.data).slice(0, 120)}` : ""}`);
  check("admin Tech Pack list", (await req(`/api/admin/orders/${id}/production-techpack`, { headers: admin })).status === 200);
  if (manifest.profile === "web") {
    // generation needs the manufacturing master, which the web profile leaves out: a clean refusal, the server stays up
    const ptp = await req(`/api/admin/orders/${id}/production-techpack`, { method: "POST", headers: admin, body: { line: 1, approvalReference: "package smoke test" } });
    const alive = (await req("/api/auth/session")).status === 200;
    check("web profile: Tech Pack generation refused cleanly (no master), server still up", ptp.status >= 400 && ptp.status < 600 && alive, `HTTP ${ptp.status} ${JSON.stringify(ptp.data).slice(0, 140)}`);
  } else {
    // the manufacturing profile must verify every pinned master file and render a real Production Tech Pack
    const t = performance.now();
    const ptp = await req(`/api/admin/orders/${id}/production-techpack`, { method: "POST", headers: admin, body: { line: 1, approvalReference: "package smoke test" } });
    const tp = ptp.data.techpack ?? {};
    check("manufacturing profile: Production Tech Pack generated", ptp.status === 200, `HTTP ${ptp.status} in ${((performance.now() - t) / 1000).toFixed(0)} s${ptp.status !== 200 ? ` ${JSON.stringify(ptp.data).slice(0, 140)}` : ""}`);
    const pdfFile = await req(`/api/admin/orders/${id}/production-techpack/${tp.jacketId}/${String(tp.dir).split("/").pop()}/pdf`, { headers: admin });
    check("manufacturing profile: Tech Pack PDF downloadable", pdfFile.status === 200 && pdfFile.data.subarray(0, 4).toString() === "%PDF", `${(pdfFile.data.length / 1048576).toFixed(1)} MB`);
  }

  const sup = await req("/api/support/messages", { method: "POST", body: { message: "Package smoke test" }, headers: { "X-Jacketek-Auth": "1" } });
  check("support message", sup.status === 201);
  check("auth session endpoint", (await req("/api/auth/session")).status === 200);
} finally {
  if (!args.includes("--keep-running")) child.kill();
  await new Promise((r) => setTimeout(r, 400));
  const errors = log.split("\n").filter((l) => /Error|error:/.test(l) && !/digitizing/.test(l));
  console.log(`\n${results.length - failed}/${results.length} passed; server log lines with errors: ${errors.length}${errors.length ? `\n  ${errors.slice(0, 5).join("\n  ")}` : ""}`);
  if (!args.includes("--keep-running")) try { rmSync(DATA, { recursive: true, force: true }); } catch { /* locked */ }
  process.exitCode = failed ? 1 : 0;
}
