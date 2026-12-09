#!/usr/bin/env node
// Builds a clean, deployable copy of the JACKETEK application in deployment-package/ (git-ignored): only what
// the live server needs (scripts/deployment/manifest.mjs) — never secrets, the database, receipts, customer
// data, backups, manufacturing sources or development output.
//
//   npm run package:production                      web profile (customer site + admin orders / payments / support)
//   npm run package:production -- --profile manufacturing   + the Tech Pack master and its pinned files
//                                                   (only for generating Production / RFQ / Development Tech Packs
//                                                   on the live server; includes licensed files — private server only)
//   options: --skip-build (use the existing dist/), --install (npm ci --omit=dev inside the package, to test it here),
//            --out <dir> (default deployment-package)
//
// The package does NOT contain the runtime volumes (manifest VOLUMES): the database / uploads (DATA_DIR) and
// the embroidery library (EMBROIDERY_LIBRARY_DIR, EMBROIDERY_LAYERS_DIR) are provisioned on the server once
// and kept across releases. See docs/deployment/PRODUCTION_ARCHITECTURE.md.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { APP, EXCLUDED_IN_APP, FORBIDDEN, liveModelFiles, manufacturingFiles, RUNTIME_DEPENDENCIES, VOLUMES } from "./manifest.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const profile = opt("--profile", "web");
if (!["web", "manufacturing"].includes(profile)) throw new Error(`Unknown profile "${profile}" (web | manufacturing).`);
const OUT = resolve(ROOT, opt("--out", "deployment-package"));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const sh = (cmd, a, cwd = ROOT) => execFileSync(cmd, a, { cwd, stdio: "inherit", shell: process.platform === "win32" });
const git = (...a) => { try { return execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim(); } catch { return null; } };

// 0 — the output folder: only ever one this script made (it carries MANIFEST.json), and never the project itself
// (OUT may not be the project folder or any folder that contains it)
if (!relative(OUT, ROOT).startsWith("..")) throw new Error("Refusing to write the package over the project.");
if (existsSync(OUT)) {
  if (!existsSync(join(OUT, "MANIFEST.json")) && readdirSync(OUT).length) throw new Error(`${OUT} exists and is not a deployment package; remove it yourself.`);
  rmSync(OUT, { recursive: true, force: true });
}

// 1 — build the website
if (!args.includes("--skip-build")) sh(npm, ["run", "build"]);
if (!existsSync(join(ROOT, "dist/index.html"))) throw new Error("dist/ is missing: run npm run build.");

// 2 — copy the application
const models = await liveModelFiles(ROOT);
const excluded = [];
const rel = (p) => relative(ROOT, p).replaceAll("\\", "/");
const skip = (path, why) => {
  excluded.push({ path, why });
  return false;
};
function keep(src) {
  const r = rel(src);
  if (!r) return true;
  if (FORBIDDEN.some((re) => re.test(r))) return skip(r, "forbidden in a package");
  const ex = EXCLUDED_IN_APP.find((e) => e.test.test(r));
  if (ex) return skip(r, ex.why);
  if (r.startsWith("dist/models/") && statSync(src).isFile() && !models.has(r)) return skip(r, "model not loaded by the site (legacy backup)");
  return true;
}
const APP_DIR = join(OUT, "app");
for (const { path } of APP) {
  const src = join(ROOT, path);
  if (!existsSync(src)) throw new Error(`Missing runtime path: ${path}`);
  cpSync(src, join(APP_DIR, path), { recursive: true, filter: keep });
}
if (profile === "manufacturing") {
  const m = manufacturingFiles(ROOT);
  if (m.missing.length) throw new Error(`Manufacturing files missing (the server would refuse to generate): ${m.missing.join(", ")}`);
  for (const f of [...m.files, ...m.dirs]) cpSync(join(ROOT, f), join(APP_DIR, f), { recursive: true });
}

// 3 — package.json with ONLY the server's runtime dependencies, at the versions the project has installed
const rootPkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const installed = (name) => JSON.parse(readFileSync(join(ROOT, "node_modules", name, "package.json"), "utf8")).version;
writeFileSync(join(APP_DIR, "package.json"), `${JSON.stringify({
  name: "jacketek-server",
  private: true,
  version: rootPkg.version,
  type: "module",
  engines: rootPkg.engines,
  scripts: { start: "node server/index.mjs" },
  dependencies: Object.fromEntries(RUNTIME_DEPENDENCIES.map((d) => [d, installed(d)])),
}, null, 2)}\n`);
sh(npm, ["install", "--package-lock-only", "--omit=dev", "--no-audit", "--no-fund", "--ignore-scripts"], APP_DIR);
if (args.includes("--install")) sh(npm, ["ci", "--omit=dev", "--no-audit", "--no-fund"], APP_DIR);

// 4 — the manifest: what is in this release (sha256 per file), where it came from, what was left out and why
const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.name === "node_modules" && dir === APP_DIR) continue;
    if (e.isDirectory()) walk(p);
    else files.push({ path: relative(APP_DIR, p).replaceAll("\\", "/"), bytes: statSync(p).size, sha256: createHash("sha256").update(readFileSync(p)).digest("hex") });
  }
})(APP_DIR);
const dirty = git("status", "--porcelain", "--", "src", "server", "scripts/production-pdf.mjs", "production-drawing", "public", "package.json");
const sum = (pred) => files.filter(pred).reduce((s, f) => s + f.bytes, 0);
const MB = (b) => +(b / 1048576).toFixed(2);
const manifest = {
  schema: "jacketek.deployment-package/1",
  createdAt: new Date().toISOString(),
  profile,
  source: { branch: git("branch", "--show-current"), commit: git("rev-parse", "HEAD"), uncommittedRuntimeChanges: dirty ? dirty.split("\n").length : 0 },
  node: rootPkg.engines?.node,
  sizeMB: {
    total: MB(sum(() => true)),
    frontendDist: MB(sum((f) => f.path.startsWith("dist/"))),
    model3d: MB(sum((f) => f.path.startsWith("dist/models/"))),
    fonts: MB(sum((f) => f.path.startsWith("dist/fonts/") || f.path.startsWith("public/fonts/"))),
    server: MB(sum((f) => f.path.startsWith("server/") || f.path.startsWith("scripts/"))),
    sharedSource: MB(sum((f) => f.path.startsWith("src/"))),
    productionDrawing: MB(sum((f) => f.path.startsWith("production-drawing/"))),
    manufacturing: MB(sum((f) => f.path.startsWith("garment-spec/"))),
  },
  runtimeDependencies: RUNTIME_DEPENDENCIES,
  volumes: VOLUMES,
  excluded: Object.values(excluded.reduce((g, e) => ((g[e.why] ??= { why: e.why, count: 0, examples: [] }).count++, g[e.why].examples.length < 3 && g[e.why].examples.push(e.path), g), {})),
  files,
};
writeFileSync(join(OUT, "MANIFEST.json"), `${JSON.stringify(manifest, null, 1)}\n`);
writeFileSync(join(OUT, "README.txt"), [
  `JACKETEK deployment package — profile "${profile}", ${manifest.createdAt}`,
  `source ${manifest.source.branch} @ ${manifest.source.commit}${manifest.source.uncommittedRuntimeChanges ? ` (+${manifest.source.uncommittedRuntimeChanges} uncommitted runtime changes)` : ""}`,
  "",
  "On the server (Node " + manifest.node + "):",
  "  1. copy app/ to the release folder;  cd app;  npm ci --omit=dev",
  "  2. settings as environment variables (names in .env.example; never a .env file in Git):",
  "     ADMIN_KEY, BOOK_CENTER_CASHIER_PIN, PAYMENT_CODE_SECRET, GROUP_INVITE_SECRET, PUBLIC_APP_URL, PORT,",
  "     DATA_DIR (persistent volume), EMBROIDERY_LIBRARY_DIR, EMBROIDERY_LAYERS_DIR, TRUST_PROXY=1 behind a reverse proxy",
  "  3. install Chromium (headless PDF generation) — only needed for admin PDF / Tech Pack generation",
  "  4. npm start   (one long-running process; SQLite allows ONE server process per DATA_DIR)",
  "",
  "Not in this package (provision once, keep across releases): " + VOLUMES.map((v) => `${v.env}=${v.default}`).join(", "),
  "",
].join("\n"));
console.log(`\nPackage: ${OUT}\n  profile ${profile}, ${files.length} files, ${manifest.sizeMB.total} MB (without node_modules)`);
console.log(`  excluded: ${manifest.excluded.map((e) => `${e.count}× ${e.why}`).join("; ")}`);
