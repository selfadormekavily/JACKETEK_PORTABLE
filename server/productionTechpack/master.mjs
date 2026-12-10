// The active base-garment master (garment-spec/ACTIVE_TECHPACK_MASTER.json, written by
// scripts/techpack-master/build-active-master.mjs). Every pinned file is checked against its SHA-256
// before a Production Tech Pack is generated: if the R2 package or its engineering data changed
// without rebuilding the registry, generation is refused (fail closed).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const MASTER_FILE = "garment-spec/ACTIVE_TECHPACK_MASTER.json";

export class MasterError extends Error {
  status = 500;
}

const verified = new Map(); // path → "size:mtime:sha" already checked in this process

function check(pin) {
  const file = join(ROOT, pin.path);
  if (!existsSync(file))
    throw new MasterError(pin.external
      ? `External master asset not provisioned: ${pin.path}. Install the supplier package: node scripts/techpack-master/provision-external-assets.mjs --from <JACKETEK_SUPPLIER_PACKAGE_R2.zip>.`
      : `Master file missing: ${pin.path}`);
  const st = statSync(file);
  const key = `${st.size}:${st.mtimeMs}:${pin.sha256}`;
  if (verified.get(pin.path) === key) return;
  const sha = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (sha !== pin.sha256) throw new MasterError(`Master file changed since the registry was built: ${pin.path}. Re-run scripts/techpack-master/build-active-master.mjs after reviewing the change.`);
  verified.set(pin.path, key);
}

/** The verified active master: { master, sha256, file(path) }. */
export function loadMaster({ file = MASTER_FILE } = {}) {
  const abs = resolve(ROOT, file);
  if (!existsSync(abs)) throw new MasterError(`No active Tech Pack master (${file}). Run scripts/techpack-master/build-active-master.mjs.`);
  const raw = readFileSync(abs);
  const master = JSON.parse(raw.toString("utf8"));
  if (master.schema !== "jacketek.active-techpack-master/1") throw new MasterError(`Unsupported master schema "${master.schema}".`);
  // withdrawn design changes (CHG-06 Balanced Oversized M, withdrawn 2026-12-09) must never come back as the active master
  const WITHDRAWN = ["CHG-06"];
  if (master.revision === "R2-CHG06" || (master.revisionChanges ?? []).some((c) => WITHDRAWN.includes(c)) || WITHDRAWN.includes(master.designBaseline?.id))
    throw new MasterError(`Active master ${master.revision} contains a withdrawn change (${WITHDRAWN.join(", ")}). Rebuild the R2-CHG07 master with scripts/techpack-master/build-active-master.mjs.`);
  // in-repo pins first (a changed engineering file is reported even where the external package is not provisioned), then external
  if (!master.sizes?.perSize) throw new MasterError("Active master has no graded size set (sizes.perSize). Rebuild it with scripts/techpack-master/build-active-master.mjs.");
  const sizePins = [master.sizes.registry, master.sizes.verification, master.sizes.bodyModel,
    ...Object.values(master.sizes.perSize).flatMap((b) => [b.patternFiles.engineeringDxf, b.patternFiles.engineeringData, b.patternFiles.supplierDxf, b.patternFiles.patternSheets, b.patternFiles.cuttingInventory])];
  const pins = [...master.supplierPackage.files, master.supplierPackage.zip, master.supplierPackage.verification, ...master.engineeringData, ...sizePins];
  for (const pin of [...pins.filter((p) => !p.external), ...pins.filter((p) => p.external)]) check(pin);
  return { master, sha256: createHash("sha256").update(raw).digest("hex"), file, path: (role) => join(ROOT, master.engineeringData.find((p) => p.role === role).path) };
}

export class SizeError extends Error {
  status = 422;
}

/**
 * The graded block of one ordered size, after proving that its pattern files really are that size:
 * the engineering data's sizeCode, every "SIZE: <x>" piece label of the production DXF, and the file names.
 * A size outside the graded set (legacy XS / XXL / 2XL, or none) is refused — never silently mapped to M.
 */
export function sizeBlockOf(master, size) {
  const S = master.sizes;
  const code = String(size ?? "").trim().toUpperCase();
  if (!code) throw new SizeError("This jacket has no size recorded; a Production Tech Pack needs one of S, M, L, XL.");
  const b = S.perSize[code];
  if (!b) throw new SizeError(`Size ${code} is not in the graded set (${S.available.join(", ")}); no pattern exists for it. Ask the customer to confirm one of ${S.available.join(", ")} before production.`);
  const F = b.patternFiles;
  for (const pin of [F.engineeringDxf, F.engineeringData, F.supplierDxf, F.patternSheets, F.cuttingInventory]) check(pin);
  const data = JSON.parse(readFileSync(join(ROOT, F.engineeringData.path), "utf8"));
  if (data.sizeCode !== code) throw new MasterError(`Size mismatch: the size ${code} pattern data (${F.engineeringData.path}) is labelled ${data.sizeCode}.`);
  const labels = [...readFileSync(join(ROOT, F.supplierDxf.path), "latin1").matchAll(/^SIZE: (\S+?)\r?$/gm)].map((m) => m[1]);
  if (!labels.length || labels.some((l) => l !== code)) throw new MasterError(`Size mismatch: the size ${code} production DXF carries piece labels ${[...new Set(labels)].join(", ") || "none"}.`);
  for (const k of ["supplierDxf", "patternSheets", "cuttingInventory"])
    if (!F[k].path.includes(`/SIZES/${code}/`) || !F[k].path.includes(`SIZE-${code}_`)) throw new MasterError(`Size mismatch: ${k} of size ${code} points to ${F[k].path}.`);
  const a0 = [F.a0Pdf, ...F.a0Plt].map((p) => {
    const file = join(ROOT, p.path);
    if (!existsSync(file)) return { ...p, state: "NOT_PROVISIONED" };
    return { ...p, state: createHash("sha256").update(readFileSync(file)).digest("hex") === p.sha256 ? "VERIFIED" : "CHANGED" };
  });
  if (a0.some((p) => p.state === "CHANGED")) throw new MasterError(`Size ${code}: an A0 print file changed since the registry was built.`);
  return { ...b, pieceLabels: labels.length, a0 };
}
