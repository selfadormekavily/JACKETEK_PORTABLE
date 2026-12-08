#!/usr/bin/env node
// External (not-in-Git) assets of the active Tech Pack master: check them, or install them from the supplier package ZIP.
//
//   node scripts/techpack-master/provision-external-assets.mjs --check
//   node scripts/techpack-master/provision-external-assets.mjs --from <path to JACKETEK_SUPPLIER_PACKAGE_R2.zip>
//
// Why: the R2 supplier package holds the reference design's artwork masters (restricted / unlicensed character artwork) and
// licensed-pattern derivatives, so it is not tracked in Git (see .gitignore). garment-spec/ACTIVE_TECHPACK_MASTER.json pins
// every package file by SHA-256 and marks it `external: true`. This script installs the package from the owner's ZIP (copy it
// from the JACKETEK owner's machine or the external backup — never from a public source) and verifies EVERY file against the
// registry: a ZIP whose hash differs from the pinned one is refused, nothing is written. The generator
// (server/productionTechpack/master.mjs) fails closed while any pinned file is missing or changed.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REG = join(ROOT, "garment-spec/ACTIVE_TECHPACK_MASTER.json");
const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] ?? true : null);

const m = JSON.parse(readFileSync(REG, "utf8"));
const all = [...m.supplierPackage.files, m.supplierPackage.zip, m.supplierPackage.verification, ...m.engineeringData];
const external = all.filter((p) => p.external);
const tracked = all.filter((p) => !p.external);
const state = (p) => {
  const f = join(ROOT, p.path);
  return !existsSync(f) ? "MISSING" : sha(f) === p.sha256 ? "OK" : "CHANGED";
};

function report() {
  const rows = all.map((p) => ({ ...p, state: state(p) }));
  const bad = (list) => rows.filter((r) => list.includes(r.path) && r.state !== "OK");
  const badTracked = bad(tracked.map((p) => p.path));
  const badExternal = bad(external.map((p) => p.path));
  console.log(`registry ${m.revision} (${m.engineeringRevision}) — ${tracked.length} in-repo pins, ${external.length} external pins`);
  for (const r of badTracked) console.log(`  IN-REPO ${r.state}: ${r.path}`);
  for (const r of badExternal) console.log(`  EXTERNAL ${r.state}: ${r.path}`);
  console.log(badTracked.length ? "IN-REPO REFERENCES BROKEN — rebuild the registry" : "in-repo references: all present and verified");
  console.log(badExternal.length ? `external assets: ${badExternal.length} not provisioned — run with --from <supplier package ZIP>` : "external assets: all provisioned and verified");
  return { badTracked, badExternal };
}

const from = arg("--from");
if (from && from !== true) {
  const zip = resolve(String(from));
  if (!existsSync(zip)) throw new Error(`ZIP not found: ${zip}`);
  const zpin = m.supplierPackage.zip;
  if (sha(zip) !== zpin.sha256) throw new Error(`Refused: ${zip} is not the pinned supplier package ZIP (sha256 ${sha(zip).slice(0, 16)}… ≠ ${zpin.sha256.slice(0, 16)}…)`);
  const tmp = mkdtempSync(join(tmpdir(), "jk-provision-"));
  try {
    // python zipfile (Python is already required by the pattern build); refuse absolute / parent paths
    execFileSync("python", ["-I", "-c", `import sys,zipfile,os
z=zipfile.ZipFile(sys.argv[1])
for n in z.namelist():
    assert not n.startswith(('/','\\\\')) and '..' not in n.split('/'), n
z.extractall(sys.argv[2])`, zip, tmp]);
    const base = dirname(m.supplierPackage.path);                     // garment-spec
    const todo = m.supplierPackage.files.map((p) => ({ p, src: join(tmp, p.path.slice(base.length + 1)) }));
    for (const { p, src } of todo) {
      if (!existsSync(src)) throw new Error(`ZIP lacks ${p.path}`);
      if (sha(src) !== p.sha256) throw new Error(`ZIP entry differs from the registry: ${p.path}`);
    }
    for (const { p, src } of todo) {                                    // all verified → install
      mkdirSync(dirname(join(ROOT, p.path)), { recursive: true });
      copyFileSync(src, join(ROOT, p.path));
    }
    copyFileSync(zip, join(ROOT, zpin.path)) ;
    console.log(`installed ${todo.length} package files + ZIP from ${zip}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
const { badTracked, badExternal } = report();
process.exit(badTracked.length ? 2 : badExternal.length && (arg("--check") || from) ? 1 : 0);
