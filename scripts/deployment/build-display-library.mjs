#!/usr/bin/env node
// Builds the WEB DISPLAY copies of the embroidery library's designs.
//
//   node scripts/deployment/build-display-library.mjs [--out <dir>] [--max 1024] [--quality 90] [--force]
//
// The library (runtime-assets/embroidery-library or EMBROIDERY_LIBRARY_DIR) is the MASTER: it is only
// read, never written. For every design whose longest side is over --max px, a resized WebP copy is
// written to <out>/assets/<designId>/display.webp (default out: runtime-assets/embroidery-library-display/ at the
// project root, git-ignored; on a server: EMBROIDERY_DISPLAY_DIR).
//
// The browser shows /embroidery-library/assets/<id>/display.webp (src/features/configurator/library/
// library.ts → displaySrc); the server answers it from this folder, or with the design's own file when
// there is no display copy (small designs). Orders, Tech Packs and production always reference and read
// the design's own full file — never this copy.
//
// Alpha is kept at full quality (alphaQuality 100) so the cut edges stay exact. A design is skipped
// (no copy: the original is shown) when the copy would not be at least 15 % smaller.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const LIBRARY = resolve(ROOT, process.env.EMBROIDERY_LIBRARY_DIR?.trim() || join("runtime-assets", "embroidery-library"));
const OUT = resolve(ROOT, opt("out", process.env.EMBROIDERY_DISPLAY_DIR?.trim() || join("runtime-assets", "embroidery-library-display")));
const MAX = Number(opt("max", 1024));
const QUALITY = Number(opt("quality", 90));
const FORCE = args.includes("--force");
if (resolve(OUT) === resolve(LIBRARY) || resolve(OUT).startsWith(resolve(LIBRARY) + "\\") || resolve(OUT).startsWith(resolve(LIBRARY) + "/")) {
  throw new Error("The display folder must not be inside the library (the library is the master and is never written).");
}

const library = JSON.parse(readFileSync(join(LIBRARY, "library.json"), "utf8"));
const report = { generated: new Date().toISOString(), max: MAX, quality: QUALITY, designs: 0, written: 0, kept: 0, skippedSmall: 0, skippedNoGain: 0, missing: 0, fullBytes: 0, displayBytes: 0 };
const PREFIX = "/embroidery-library/assets/";
const seen = new Set();
for (const d of library.designs) {
  if (typeof d.asset !== "string" || !d.asset.startsWith(PREFIX)) continue;
  const rel = d.asset.slice(PREFIX.length);
  const id = rel.split("/")[0];
  if (seen.has(id)) continue;
  seen.add(id);
  report.designs++;
  const src = join(LIBRARY, "assets", ...rel.split("/"));
  if (!existsSync(src)) {
    report.missing++;
    continue;
  }
  const fullBytes = statSync(src).size;
  const out = join(OUT, "assets", id, "display.webp");
  if (Math.max(d.width ?? 0, d.height ?? 0) <= MAX) {
    report.skippedSmall++;
    report.fullBytes += fullBytes;
    report.displayBytes += fullBytes;
    continue;
  }
  if (existsSync(out) && !FORCE && statSync(out).mtimeMs >= statSync(src).mtimeMs) {
    report.kept++;
    report.fullBytes += fullBytes;
    report.displayBytes += statSync(out).size;
    continue;
  }
  const buf = await sharp(readFileSync(src))
    .resize(MAX, MAX, { fit: "inside", kernel: "lanczos3", withoutEnlargement: true })
    .webp({ quality: QUALITY, alphaQuality: 100, smartSubsample: true, effort: 5 })
    .toBuffer();
  report.fullBytes += fullBytes;
  if (buf.length > fullBytes * 0.85) {
    report.skippedNoGain++;
    report.displayBytes += fullBytes;
    continue;
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, buf);
  report.written++;
  report.displayBytes += buf.length;
  if (report.written % 100 === 0) console.log(`  ${report.written} written…`);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "display-report.json"), JSON.stringify(report, null, 2) + "\n");
const mb = (b) => (b / 1048576).toFixed(1);
console.log(
  `designs ${report.designs}: ${report.written} written, ${report.kept} up to date, ${report.skippedSmall} already ≤ ${MAX}px, ` +
    `${report.skippedNoGain} not worth it, ${report.missing} missing\n` +
    `full files ${mb(report.fullBytes)} MB → display set ${mb(report.displayBytes)} MB (${(100 - (100 * report.displayBytes) / report.fullBytes).toFixed(1)} % smaller)\n` +
    `out: ${OUT}`
);
