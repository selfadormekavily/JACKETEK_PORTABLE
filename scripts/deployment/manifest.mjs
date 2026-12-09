// THE definition of what the live JACKETEK server needs, used by package-production.mjs (builds the deploy
// package) and audit-production.mjs (checks a package or the working tree). Derived from the code
// (docs/deployment/PRODUCTION_ARCHITECTURE.md explains each entry); change it together with the code.
//
// Three kinds of runtime data:
//   APP       — copied into the package: the built site, the Node server and what it loads at runtime.
//   VOLUMES   — runtime data that is NOT part of an application release: mounted / provisioned separately
//               on the server and kept across deploys (the database and uploads, the embroidery library).
//   MANUFACTURING (optional profile "manufacturing") — the active Tech Pack master and the files it pins,
//               needed only if Production / RFQ / Development Tech Packs are generated ON the live server.
//               Includes licensed material (the supplier package, the S.i. Graphics flat): private server only.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Paths (relative to the project root) copied into the package for every profile. */
export const APP = [
  // the built website (Vite); legacy model backups in dist/models are filtered by liveModelFiles()
  { path: "dist", why: "the website (static files, served by server/index.mjs)" },
  { path: "server", why: "the Node server (Node built-ins + esbuild + libphonenumber-js)" },
  // server/tsModule.mjs, productionTechpack/geometry.mjs, textArtwork.mjs, colourways.mjs and techpack/development.mjs
  // bundle the site's own TypeScript with esbuild AT RUNTIME (pricing, catalogue, embroidery, payments rules)
  { path: "src", why: "shared TypeScript compiled by the server at runtime (order validation, pricing, embroidery)" },
  { path: "scripts/production-pdf.mjs", why: "imported by server/index.mjs (admin legacy production PDF)" },
  { path: "production-drawing", why: "legacy production PDF generator + its size chart (admin)" },
  { path: "public/fonts", why: "embroidery fonts read by the server (text artwork, PDFs)" },
  { path: ".env.example", why: "names of the settings (no values)" },
];

/** Never in a package, whatever the profile (checked by the audit). */
export const FORBIDDEN = [
  /^\.env(\.|$)(?!example$)/, /(^|\/)server-data(\/|$)/, /\.db(-wal|-shm)?$/, /(^|\/)payment-receipts(\/|$)/, /(^|\/)node_modules\/\.cache(\/|$)/,
  /(^|\/)(dev-output|archive|research|research_notes|design-refs|reports|backups?)(\/|$)/, /(^|\/)\.git(\/|$)/, /\.map$/,
  /(^|\/)(secrets|group-invite\.key)(\/|$)/, /\.(blend1?|zprj|zpac|obj|fbx|bphys|ai|eps)$/i, /(^|\/)deployment-package(\/|$)/,
];

/** Files kept out of the package although they sit under an APP path (proven unused at runtime). */
export const EXCLUDED_IN_APP = [
  { test: /^public\/fonts\/.*\.md$/i, why: "font licence notes (documentation)" },
  { test: /^dist\/assets\/texture\/grain-240\.png$/, why: "unreferenced texture (only grain-soft-240.png is used)" },
  { test: /^dist\/jacketek-icon-source\.png$/, why: "favicon source artwork, not referenced by the site" },
  { test: /^src\/.*\.(test|spec)\.[jt]sx?$/, why: "tests" },
];

/** Runtime data the server needs but that is deployed and kept separately (never inside a release). */
export const VOLUMES = [
  { env: "DATA_DIR", default: "server-data", persistent: true, why: "SQLite database (WAL), payment receipts, generated PDFs / tech packs, migration backups, generated secrets" },
  { env: "EMBROIDERY_LIBRARY_DIR", default: "runtime-assets/embroidery-library", persistent: false, why: "embroidery library (1,866 designs: thumbnails + 1920 px masters, letter templates, colourways) — read-only, served publicly" },
  { env: "EMBROIDERY_DISPLAY_DIR", default: "runtime-assets/embroidery-library-display", persistent: false, why: "≤1024 px WebP display copies of the library's designs for the browser (build-display-library.mjs) — read-only, served publicly; optional (missing copies fall back to the design file)" },
  { env: "EMBROIDERY_LAYERS_DIR", default: "embroidery-library-layers", persistent: false, why: "colour-layer overlay for the library (derived from licensed artwork) — read-only, served publicly" },
];

/** The production server's npm dependencies (everything else is bundled into dist/). */
export const RUNTIME_DEPENDENCIES = ["esbuild", "libphonenumber-js"];

/** Model files under dist/models the site actually loads (MODEL_ASSETS in src/three/assets.ts). */
export async function liveModelFiles(root) {
  const esbuild = await import("esbuild");
  const out = esbuild.buildSync({ entryPoints: [join(root, "src/three/assets.ts")], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
  const { MODEL_ASSETS } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
  const urls = [MODEL_ASSETS.configuratorJacket, ...Object.values(MODEL_ASSETS.jackets)].filter(Boolean);
  return new Set(urls.map((u) => `dist${decodeURI(u)}`));
}

/** The manufacturing profile: the active master, every file it pins (SHA-verified at runtime), the specs, the RFQ flat. */
export function manufacturingFiles(root) {
  const master = JSON.parse(readFileSync(join(root, "garment-spec/ACTIVE_TECHPACK_MASTER.json"), "utf8"));
  const s = master.sizes;
  // the same pin list server/productionTechpack/master.mjs loadMaster() verifies
  const sizePins = [s.registry, s.verification, s.bodyModel,
    ...Object.values(s.perSize).flatMap((b) => [b.patternFiles.engineeringDxf, b.patternFiles.engineeringData, b.patternFiles.supplierDxf, b.patternFiles.patternSheets, b.patternFiles.cuttingInventory])];
  const pins = [...master.supplierPackage.files, master.supplierPackage.zip, master.supplierPackage.verification, ...master.engineeringData, ...sizePins];
  const files = new Set([
    "garment-spec/ACTIVE_TECHPACK_MASTER.json",
    "garment-spec/jacketek-master-spec-v0.1.json",
    "garment-spec/jacketek-master-spec-v0.2.json",
    "garment-spec/jacketek-development-size-chart-v0.1.json",
    ...pins.filter(Boolean).map((p) => p.path),
  ]);
  const missing = [...files].filter((f) => !existsSync(join(root, f)));
  return { files: [...files], dirs: ["garment-spec/working-varsity-flat"], missing };
}
