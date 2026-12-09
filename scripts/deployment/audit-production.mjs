#!/usr/bin/env node
// Production footprint audit. Paths and sizes only — never file contents (no customer data, no secrets).
//
//   node scripts/deployment/audit-production.mjs                         audits deployment-package/
//   node scripts/deployment/audit-production.mjs --package <dir>         another package
//   node scripts/deployment/audit-production.mjs --project               what a build of THIS working tree would ship
//
// Reports: total size, frontend build, 3D models, fonts, largest files, production node_modules (if installed),
// required runtime paths present / missing, runtime volumes, and anything forbidden in a release
// (exit code 1 if a forbidden path or a missing required path is found).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { APP, EXCLUDED_IN_APP, FORBIDDEN, liveModelFiles, VOLUMES } from "./manifest.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const project = args.includes("--project");
const at = args.indexOf("--package");
const pkgDir = resolve(ROOT, at >= 0 ? args[at + 1] : "deployment-package");
const base = project ? ROOT : join(pkgDir, "app");
if (!existsSync(base)) {
  console.error(`Nothing to audit at ${base} (run npm run package:production, or use --project).`);
  process.exit(2);
}
const MB = (b) => (b / 1048576).toFixed(2).padStart(9) + " MB";

function walk(dir, out = [], skip = () => false) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    const r = relative(base, p).replaceAll("\\", "/");
    if (skip(r, e)) continue;
    if (e.isDirectory()) walk(p, out, skip);
    else if (e.isFile()) out.push({ path: r, bytes: statSync(p).size });
  }
  return out;
}

let files;
if (project) {
  // what package-production.mjs would take from this working tree
  const models = await liveModelFiles(ROOT);
  files = APP.flatMap(({ path }) => {
    const p = join(ROOT, path);
    if (!existsSync(p)) return [];
    return statSync(p).isFile() ? [{ path, bytes: statSync(p).size }] : walk(p, [], (r) => FORBIDDEN.some((re) => re.test(r))).filter((f) => f.path.startsWith(path));
  }).filter((f) => !EXCLUDED_IN_APP.some((e) => e.test.test(f.path)) && !(f.path.startsWith("dist/models/") && !models.has(f.path)));
} else {
  files = walk(base, [], (r) => r === "node_modules");
}
const sum = (pred) => files.filter(pred).reduce((s, f) => s + f.bytes, 0);
const group = (prefix) => sum((f) => f.path.startsWith(prefix));

console.log(`JACKETEK production audit — ${project ? "working tree (what a package would contain)" : base}\n`);
if (!project && existsSync(join(pkgDir, "MANIFEST.json"))) {
  const m = JSON.parse(readFileSync(join(pkgDir, "MANIFEST.json"), "utf8"));
  console.log(`package: profile ${m.profile}, from ${m.source.branch} @ ${String(m.source.commit).slice(0, 7)}${m.source.uncommittedRuntimeChanges ? ` (+${m.source.uncommittedRuntimeChanges} uncommitted)` : ""}, ${m.createdAt}`);
}
console.log(`application files: ${files.length}, ${MB(sum(() => true)).trim()}`);
for (const [label, prefix] of [["frontend build (dist/)", "dist/"], ["  of which 3D models", "dist/models/"], ["  of which fonts", "dist/fonts/"], ["  of which bundles + site images", "dist/assets/"], ["server", "server/"], ["shared TypeScript (src/)", "src/"], ["server fonts (public/fonts)", "public/fonts/"], ["production-drawing", "production-drawing/"], ["manufacturing (garment-spec/)", "garment-spec/"]])
  console.log(`  ${label.padEnd(34)}${MB(group(prefix))}`);
const js = files.filter((f) => /^dist\/assets\/.*\.(js|css)$/.test(f.path));
console.log(`  JS + CSS bundles: ${js.length} files, ${MB(js.reduce((s, f) => s + f.bytes, 0)).trim()} raw (served compressed: see staticFiles.mjs)`);

console.log("\nlargest files:");
for (const f of [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 15)) console.log(`  ${MB(f.bytes)}  ${f.path}`);

const nm = join(base, "node_modules");
if (existsSync(nm)) {
  const deps = walk(nm, [], () => false);
  const top = readdirSync(nm).filter((d) => !d.startsWith("."));
  console.log(`\nproduction node_modules: ${MB(deps.reduce((s, f) => s + f.bytes, 0)).trim()} in ${deps.length} files — ${top.join(", ")}`);
} else if (!project) console.log("\nproduction node_modules: not installed in the package (the server runs `npm ci --omit=dev`)");

const missing = APP.filter(({ path }) => !files.some((f) => f.path === path || f.path.startsWith(`${path}/`)));
console.log(`\nrequired runtime paths: ${APP.length - missing.length}/${APP.length} present${missing.length ? ` — MISSING: ${missing.map((m) => m.path).join(", ")}` : ""}`);
console.log("runtime volumes (provisioned separately, never in a release):");
for (const v of VOLUMES) {
  const p = resolve(ROOT, v.default);
  const size = project && existsSync(p) ? walk(p, [], () => false).reduce((s, f) => s + f.bytes, 0) : null;
  console.log(`  ${v.env.padEnd(24)} ${v.persistent ? "persistent" : "read-only "}  ${size === null ? "" : MB(size).trim() + " here"}  — ${v.why}`);
}

const forbidden = files.filter((f) => FORBIDDEN.some((re) => re.test(f.path)));
const big = files.filter((f) => f.bytes > 20 * 1048576);
console.log(`\nforbidden / private paths in the release: ${forbidden.length ? forbidden.slice(0, 20).map((f) => f.path).join(", ") : "none"}`);
if (big.length) console.log(`files over 20 MB (check they are meant to ship): ${big.map((f) => f.path).join(", ")}`);
process.exit(forbidden.length || missing.length ? 1 : 0);
