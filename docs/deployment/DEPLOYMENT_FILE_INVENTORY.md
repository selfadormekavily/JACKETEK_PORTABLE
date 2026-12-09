# JACKETEK — Deployment File Inventory

Measured 2026-12-09 on `C:\JACKETEK_PORTABLE` (branch `deployment-audit-cleanup`, from `31dee8f`).
Every size below was measured. Nothing in the working folder was deleted by this audit (see
[DEPLOYMENT_AUDIT.md](DEPLOYMENT_AUDIT.md) §Cleanup). The deployment package is built from
`scripts/deployment/manifest.mjs`, which is the single definition of what the live server needs.

## 1. Totals (before)

| Measure | Value |
|---|---:|
| Whole project folder | **5,091.97 MB** in **22,880 files** |
| `node_modules` (development install) | 249.93 MB, 13,344 files |
| `public/` (copied into every build) | 162.90 MB, of which `public/models` 155.00 MB |
| `dist/` (last build) | 164.86 MB, of which `dist/models` 155.00 MB |
| 3D files (`.glb` 312.69, `.obj` 158.91, `.fbx` 48.65, `.blend`/`.blend1` 121.51, `.bphys` sim cache 238.20) | 879.96 MB |
| Embroidery library (`runtime-assets/embroidery-library`) | 1,662.22 MB, 4,434 files |
| Embroidery colour layers (`embroidery-library-layers`) | 23.41 MB, 690 files |
| `garment-spec/` | 1,791.53 MB, 2,076 files |
| `server-data/` (local DB + generated files) | 296.04 MB |
| — database `jacketek.db` + WAL | 107.12 MB + 20.6 MB (SQLite reports 112 MB / 28,387 pages) |
| — migration backups `server-data/backups` | 135.55 MB (4 full DB copies) |
| — generated production PDFs `server-data/production` | 34 MB |
| — Qi receipts `server-data/payment-receipts` | 0 (none uploaded yet) |
| `dev-output/` (QA screenshots, sample tech packs) | 133.38 MB |
| `archive/` (old reference copy incl. an old `server-data`) | 340.91 MB |
| Log files (`*.log`, outside node_modules) | 0.13 MB (QA runs only; the server writes no log files) |
| DXF / ZPRJ / ZPAC / AI / EPS | 2.72 / 46.09 / 29.56 / 325.95 / 97.00 MB |
| Source maps (`.map`, all in node_modules) | 71.10 MB — none in `dist/` |
| `.git` | 197.93 MB |

## 2. Classification of every significant directory

Legend for the columns: **Site** = the public website needs it in the browser · **Server** = the Node server
reads it · **Admin** = needed for admin functions · **Mfg** = needed for manufacturing / tech-pack work ·
**Prod** = must exist on the production server · **Git** = belongs in Git.

| Path | MB | Category | Purpose | Site | Server | Admin | Mfg | Prod | Git | Belongs |
|---|---:|---|---|:-:|:-:|:-:|:-:|:-:|:-:|---|
| `src/` | 1.48 | SOURCE_REQUIRED + RUNTIME_REQUIRED | React app source; the server also compiles parts of it **at runtime** with esbuild (pricing, catalogue, embroidery, payments rules) | build | yes | yes | — | **yes** | yes | package |
| `server/` | 0.50 | RUNTIME_REQUIRED | Node HTTP server, API, DB, payments, support, groups, PDFs | — | yes | yes | yes | **yes** | yes | package |
| `dist/` | 164.86 | GENERATED_OUTPUT (deployable) | Vite build of the website | yes | served | yes | — | **yes, filtered** (23.34 MB) | no | package |
| `public/` | 162.90 | BUILD_REQUIRED | Static files copied into `dist/`; `public/fonts` is also read by the server | yes | fonts | — | — | fonts only | yes (except legacy GLBs, ignored) | build input |
| `public/models/*REALISM_PHASE*.glb` (3) | 141.23 | BACKUP | Legacy jacket models, git-ignored local backups; not loaded by the site (`MODEL_ASSETS`) | no | no | no | no | **no** | no | local backup |
| `public/models/fidelio_varsity_v09.glb` | 13.77 | RUNTIME_REQUIRED | The live 3D jacket | yes | served | — | — | **yes** | yes | package |
| `production-drawing/` | 12.57 | RUNTIME_REQUIRED (admin) | Legacy per-order production PDF (`scripts/production-pdf.mjs`, imported by the server) | — | yes | yes | — | **yes** | yes | package |
| `scripts/production-pdf.mjs` | 0.03 | RUNTIME_REQUIRED (admin) | Imported by `server/index.mjs` | — | yes | yes | — | **yes** | yes | package |
| `scripts/` (rest) | 2.33 | DEVELOPMENT_ONLY / TEST_ONLY | Tests, QA, pattern/grading/A0 tools, deployment tools | — | — | — | tools | no | yes | Git |
| `runtime-assets/embroidery-library/` | 1,662.22 | PRIVATE_RUNTIME_REQUIRED (served publicly) | Embroidery library: `library.json`, thumbnails, 1920 px masters, letter templates, colourways | yes | yes | yes | yes (order artwork) | **yes — as a volume** | no (only a small tracked subset) | server volume `EMBROIDERY_LIBRARY_DIR` |
| `embroidery-library-layers/` | 23.41 | PRIVATE_RUNTIME_REQUIRED (served publicly) | Colour-layer overlay for the library | yes | yes | — | — | **yes — as a volume** | no | server volume `EMBROIDERY_LAYERS_DIR` |
| `server-data/` | 296.04 | PRIVATE_RUNTIME_REQUIRED (local dev instance) | This PC's database, receipts, generated PDFs, secrets, migration backups | — | yes | yes | — | **a fresh one** (never copy this one) | **never** | server volume `DATA_DIR` (+ backups) |
| `node_modules/` | 249.93 | BUILD_REQUIRED | Development install | — | 2 packages | — | — | production install only (19.32 MB) | no | `npm ci --omit=dev` on the server |
| `garment-spec/ACTIVE_TECHPACK_MASTER.json` + 54 pinned files | 70.5 | MANUFACTURING_ONLY (server-optional) | Active Production Tech Pack master; SHA-verified on every generation | — | if PTP generated on server | yes | yes | **only "manufacturing" profile** | master + in-repo pins yes; supplier package/ZIP no (licensed) | private server only |
| `garment-spec/jacketek-master-spec-v0.1/v0.2.json`, dev size chart, `working-varsity-flat/` | 0.6 | MANUFACTURING_ONLY (server-optional) | RFQ and Development Tech Pack generators | — | if generated on server | yes | yes | manufacturing profile | yes (flat is licensed, ignored) | private server only |
| `garment-spec/JACKETEK_SUPPLIER_PACKAGE_R2/` (+ ZIP) | 33.5 + 32.2 | MANUFACTURING_ONLY — NOT FOR LIVE HOST* | Licensed supplier package, pinned by the active master | — | *only PTP | — | yes | *manufacturing profile only | **no** (licensed) | private storage |
| `garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/` | 88.45 | MANUFACTURING_ONLY — NOT FOR LIVE HOST (except pinned files) | Factory master: DXF, traceability, sizes | — | pins only | — | yes | pins in manufacturing profile | partly | Git + backup |
| `garment-spec/JACKETEK_R2_BUILD_SOURCES/` | 13 | MANUFACTURING_ONLY | R2 build sources (some pinned) | — | pins only | — | yes | pins in manufacturing profile | partly | Git + backup |
| `garment-spec/si-graphics-varsity-techpack/` | 518.6 | MANUFACTURING_ONLY — NOT FOR LIVE HOST | Purchased S.i. Graphics tech pack (AI/EPS/PDF) — licensed | — | — | — | reference | **no** | **no** | private backup |
| `garment-spec/varsity-mv2-source/` | 302.16 | MANUFACTURING_ONLY — NOT FOR LIVE HOST | Purchased CLO varsity source (ZPRJ/OBJ/FBX) — licensed | — | — | — | source | **no** | **no** | private backup |
| `garment-spec/jacketek-pattern-v0.1/` | 216.57 | MANUFACTURING_ONLY — NOT FOR LIVE HOST | Pattern v0.1 + CLO live-design runs | — | — | — | history | **no** | working/ no | private backup |
| `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/` | 394.6 | ARCHIVE (dev) — NOT FOR LIVE HOST | Blender fit simulation incl. 238 MB `.bphys` caches | — | — | — | study | **no** | **no** | private backup |
| `garment-spec/JACKETEK_MANUFACTURER_INTRODUCTION/` | 84.95 | MANUFACTURING_ONLY — NOT FOR LIVE HOST | Manufacturer introduction PDFs | — | — | — | yes | **no** | as now | backup |
| `garment-spec/JACKETEK_R2_IRAN_SUPPLIER_PACKAGE/` (+ZIP) | 34 | MANUFACTURING_ONLY — NOT FOR LIVE HOST | Persian supplier package (licensed content) | — | — | — | yes | **no** | **no** | private backup |
| `garment-spec/JACKETEK_R2_CHG06_3D_MODEL/`, `…CHG07_3D_MODEL/` | 19 + 19 | MANUFACTURING_ONLY — NOT FOR LIVE HOST | Blender jacket models from the licensed CLO garment (CHG-06 archived, CHG-07 active candidate) | — | — | — | yes | **no** | **no** (now git-ignored) | private backup |
| `garment-spec/JACKETEK_R2_A0_PRINT_READY/`, `R2_REFERENCE_SPECS_COMPARISON/`, `JACKETEK_R3_PATTERN_STUDY/`, `sample-development/` | 11 | MANUFACTURING_ONLY — NOT FOR LIVE HOST | A0 print set, spec comparisons, R3 study, sample notes | — | — | — | yes | **no** | as now | Git / backup |
| `garment-spec/*.json, *.md` (specs, matrices) | ~0.5 | SOURCE_REQUIRED (manufacturing) | Master specs, size charts, measurement methods | — | v0.1/v0.2/size chart only | — | yes | manufacturing profile (3 files) | yes | Git |
| `dev-output/` | 133.38 | GENERATED_OUTPUT / TEMPORARY | QA screenshots, sample tech packs, CHG-06 implementation samples | — | — | — | — | **no** | no (ignored) | local; safe to clear after review |
| `archive/old-reference/` | 340.91 | ARCHIVE | Old reference copy, including an old `server-data` (test orders) | — | — | — | — | **no** | no (ignored) | private backup |
| `design-refs/` | 32.54 | DEVELOPMENT_ONLY | Design reference images | — | — | — | — | **no** | no (ignored) | local |
| `research/`, `research_notes/` | 16.21 | DEVELOPMENT_ONLY | Sourcing research | — | — | — | — | **no** | no / as now | local |
| `reports/` | 0.43 | SOURCE_REQUIRED (docs) | Spec validation reports | — | — | — | — | **no** | yes | Git |
| `docs/` | <1 | SOURCE_REQUIRED (docs) | Documentation incl. these reports | — | — | — | — | **no** | yes | Git |
| `.git/` | 197.93 | SOURCE_REQUIRED | Repository history | — | — | — | — | **no** | — | GitHub |
| `deployment-package/` | 62.93 (with prod deps) | GENERATED_OUTPUT | The clean release built by `npm run package:production` | — | — | — | — | **this is what is uploaded** | no (ignored) | regenerate any time |

UNKNOWN: none. Every directory above has a known purpose, so nothing was classified UNKNOWN.

## 3. Files under deployable paths that are left out of the release

| Excluded | MB | Reason (proved) |
|---|---:|---|
| `dist/models/fidelio jacket_REALISM_PHASE2B.glb`, `…PHASE5_CLOTH_LOWRES.glb`, `…PHASE8_ORIGINAL_COLLAR_RESTORED.glb` (+ an empty `.gitkeep`) | 141.23 | Not in `MODEL_ASSETS` (resolved from `src/three/assets.ts` at package time), never requested by the site |
| `dist/assets/texture/grain-240.png` | 0.21 | No reference anywhere; CSS uses `grain-soft-240.png` |
| `dist/jacketek-icon-source.png` | 0.08 | Favicon source artwork; no HTML, manifest or code reference |
| `public/fonts/**/*.md`, `src/**/*.test.*` | <0.01 | Documentation / tests |

These files stay in the working folder. They are left out only of the release.

## 4. Business-critical data: preserved, NOT FOR LIVE HOST

The following are **not** needed by the public web server. They were **not deleted**, and the
deployment package never contains them: patterns and DXF (`JACKETEK_FACTORY_MASTER_ORIG_R2`, per-size
`sizes/`), the A0 print set, CLO/ZPRJ/OBJ/FBX sources (`varsity-mv2-source`, `jacketek-pattern-v0.1`), the
supplier packages and ZIPs, the S.i. Graphics licensed tech pack, the manufacturer introduction, the
change records (`traceability/design-change-*.json`), the Blender 3D model folders and the fit simulation.
The **only** exception is opt-in: the "manufacturing" package profile carries the active master and its 54
pinned files (70.5 MB, including the licensed supplier package). Use it only if Production Tech Packs are to
be generated on a private, access-controlled server.

The working tree also holds **uncommitted** sizing and grading work (graded `sizes/`, CHG-07 record, grading
verification, `scripts/jacketek-grading/`, the active master and its tests). This audit left it untouched and did
not commit it.

<!-- appendix generated from the measured inventory -->
## Appendix A — Largest 100 files (before)

Order numbers in paths are redacted. Sizes in MB.

| # | MB | Path |
|---:|---:|---|
| 1 | 123.07 | `.git/objects/pack/pack-a760515690555ab1bfaee12298dfd1b2a6f98ba1.pack` |
| 2 | 107.12 | `server-data/jacketek.db` |
| 3 | 72.40 | `garment-spec/si-graphics-varsity-techpack/Example/S.i. Graphics - Varsity Jacket Techpack Template.eps` |
| 4 | 63.92 | `garment-spec/jacketek-pattern-v0.1/working/clo-live-design/D-59a2a5aab079/DEV-01/JACKETEK_D-59a2a5aab079_PATTERN-DEV-01_from-CLO.obj` |
| 5 | 59.84 | `garment-spec/jacketek-pattern-v0.1/working/clo-live-design/D-59a2a5aab079/DEV-01/JACKETEK_D-59a2a5aab079_PATTERN-DEV-01_FINAL.obj` |
| 6 | 52.11 | `archive/old-reference/server-data/production/JK-<order>/FIDELIO_JK-<order>_PRODUCTION_DRAWING.pdf` |
| 7 | 47.47 | `public/models/fidelio jacket_REALISM_PHASE8_ORIGINAL_COLLAR_RESTORED.glb` |
| 8 | 47.47 | `dist/models/fidelio jacket_REALISM_PHASE8_ORIGINAL_COLLAR_RESTORED.glb` |
| 9 | 47.47 | `public/models/fidelio jacket_REALISM_PHASE5_CLOTH_LOWRES.glb` |
| 10 | 47.47 | `dist/models/fidelio jacket_REALISM_PHASE5_CLOTH_LOWRES.glb` |
| 11 | 46.28 | `public/models/fidelio jacket_REALISM_PHASE2B.glb` |
| 12 | 46.28 | `dist/models/fidelio jacket_REALISM_PHASE2B.glb` |
| 13 | 45.85 | `garment-spec/varsity-mv2-source/original-zips/FBX-varsity-mv2-toshitimo.zip` |
| 14 | 38.91 | `archive/old-reference/server-data/jacketek-old-reference.db` |
| 15 | 38.91 | `archive/old-reference/server-data/jacketek-old-reference.consolidated.db` |
| 16 | 35.75 | `server-data/backups/jacketek-before-v5-2026-12-07T14-02-15-586Z.db` |
| 17 | 35.64 | `server-data/backups/jacketek-before-v4-2026-12-06T21-50-02-921Z.db` |
| 18 | 35.48 | `garment-spec/si-graphics-varsity-techpack/Example/S.i. Graphics - Varsity Jacket Techpack Template.ai` |
| 19 | 32.61 | `archive/old-reference/server-data/production/JK-<order>/FIDELIO_JK-<order>_PRODUCTION_DRAWING.pdf` |
| 20 | 32.23 | `garment-spec/JACKETEK_SUPPLIER_PACKAGE_R2.zip` |
| 21 | 32.14 | `garment-spec/varsity-mv2-source/original-zips/OBJ-varsity-mv2-toshitimo.zip` |
| 22 | 32.12 | `server-data/backups/jacketek-before-v3-2026-10-09T15-40-35-119Z.db` |
| 23 | 32.11 | `garment-spec/varsity-mv2-source/extracted/fbx/varsity_thick_unweld_mv2_toshitimo.fbx` |
| 24 | 32.04 | `server-data/backups/jacketek-before-v1-2026-10-09T14-56-13-121Z.db` |
| 25 | 32.04 | `garment-spec/JACKETEK_R2_IRAN_SUPPLIER_PACKAGE.zip` |
| 26 | 31.73 | `.git/objects/e3/b564c78d0465822441f6b91e2770ba08c0a9bb` |
| 27 | 25.70 | `garment-spec/JACKETEK_MANUFACTURER_INTRODUCTION/JACKETEK_Manufacturer_Introduction_3_Languages.zip` |
| 28 | 24.61 | `garment-spec/si-graphics-varsity-techpack/Blank/S.i. Graphics - Varsity Jacket Techpack Template.eps` |
| 29 | 22.67 | `garment-spec/jacketek-pattern-v0.1/working/clo-live-design/D-59a2a5aab079/DEV-01/JACKETEK_D-59a2a5aab079_PATTERN-DEV-01_FINAL.zprj` |
| 30 | 22.53 | `garment-spec/si-graphics-varsity-techpack/Example/S.i. Graphics - Varsity Jacket Techpack Template.pdf` |
| 31 | 21.68 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 4.ai` |
| 32 | 20.29 | `server-data/jacketek.db-wal` |
| 33 | 17.32 | `garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/supplier-build/artwork-sheets.html` |
| 34 | 16.54 | `garment-spec/varsity-mv2-source/extracted/fbx/varsity_thin_unweld_mv2_toshitimo.fbx` |
| 35 | 16.20 | `garment-spec/varsity-mv2-source/extracted/obj/varsity_thin_unweld_mv2_toshitimo.zip` |
| 36 | 16.17 | `garment-spec/varsity-mv2-source/extracted/obj/varsity_thin_weld_mv2_toshitimo.zip` |
| 37 | 14.31 | `garment-spec/JACKETEK_R2_CHG06_3D_MODEL/02_BLENDER/JACKETEK_R2_CHG06_OVERSIZED_M.blend` |
| 38 | 14.26 | `garment-spec/JACKETEK_R2_CHG07_3D_MODEL/02_BLENDER/JACKETEK_R2_CHG07_M.blend` |
| 39 | 14.16 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/04_BLENDER/R2/JACKETEK_R2_fit_project.blend` |
| 40 | 14.14 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/04_BLENDER/R3-C/JACKETEK_R3-C_fit_project.blend` |
| 41 | 14.14 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/04_BLENDER/R3-B/JACKETEK_R3-B_fit_project.blend` |
| 42 | 14.14 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/04_BLENDER/R3-B/JACKETEK_R3-B_fit_project.blend1` |
| 43 | 14.13 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/04_BLENDER/R3-A/JACKETEK_R3-A_fit_project.blend` |
| 44 | 13.77 | `public/models/fidelio_varsity_v09.glb` |
| 45 | 13.77 | `dist/models/fidelio_varsity_v09.glb` |
| 46 | 13.75 | `research/uae-varsity-sourcing/whatsapp-outreach/selected-images/JACKETEK-Development-Tech-Pack.pdf` |
| 47 | 13.15 | `garment-spec/JACKETEK_SUPPLIER_PACKAGE_R2/03_ARTWORK/JACKETEK_Artwork_Specification_Sheets_FULL-SIZE.pdf` |
| 48 | 13.15 | `garment-spec/JACKETEK_R2_IRAN_SUPPLIER_PACKAGE/04_ARTWORK/FULL_SIZE_SHEETS/JACKETEK_Artwork_Specification_Sheets_FULL-SIZE.pdf` |
| 49 | 12.93 | `.git/objects/0a/72dc7a075980770ba2949114d56271a9d19f73` |
| 50 | 12.89 | `archive/old-reference/server-data/production/JK-<order>/FIDELIO_JK-<order>_PRODUCTION_DRAWING.production-order.json` |
| 51 | 12.81 | `dev-output/production-techpack-samples-2026-12-08/JK-<order>/JK-<order>/R2-94dbf18c67a8/JACKETEK_Production_Tech_Pack_JK-<order>.pdf` |
| 52 | 12.81 | `dev-output/production-techpack-samples-2026-12-08/JK-<order>/JK-<order>/R2-89c2edc0f627/JACKETEK_Production_Tech_Pack_JK-<order>.pdf` |
| 53 | 12.32 | `dev-output/R2_CHG06_IMPLEMENTATION/customer-techpack-samples/JK-<order>/JK-<order>/R2-CHG06-4ace1573b22f/JACKETEK_Production_Tech_Pack_JK-<order>.pdf` |
| 54 | 12.32 | `dev-output/R2_CHG06_IMPLEMENTATION/customer-techpack-samples/JK-<order>/JK-<order>/R2-CHG06-0f7964745567/JACKETEK_Production_Tech_Pack_JK-<order>.pdf` |
| 55 | 12.25 | `dev-output/production-techpack-samples-2026-12-08/JK-<order>/JK-<order>/R2-320d9affaf13/JACKETEK_Production_Tech_Pack_JK-<order>.pdf` |
| 56 | 12.12 | `garment-spec/varsity-mv2-source/exports/clo-data/bom.json/bom.json.zprj` |
| 57 | 11.76 | `dev-output/R2_CHG06_IMPLEMENTATION/customer-techpack-samples/JK-<order>/JK-<order>/R2-CHG06-b5104b08a524/JACKETEK_Production_Tech_Pack_JK-<order>.pdf` |
| 58 | 11.72 | `garment-spec/varsity-mv2-source/extracted/obj/varsity_thin_weld_mv2_toshitimo/varsity_thin_weld_mv2_toshitimo_normal_1001.png` |
| 59 | 11.72 | `garment-spec/varsity-mv2-source/extracted/obj/varsity_thin_unweld_mv2_toshitimo/varsity_thin_unweld_mv2_toshitimo_normal_1001.png` |
| 60 | 11.30 | `garment-spec/jacketek-pattern-v0.1/working/clo-live-design/D-59a2a5aab079/DEV-01/JACKETEK_D-59a2a5aab079_PATTERN-DEV-01.zprj` |
| 61 | 11.12 | `garment-spec/si-graphics-varsity-techpack/Blank/S.i. Graphics - Varsity Jacket Techpack Template.ai` |
| 62 | 10.34 | `garment-spec/si-graphics-varsity-techpack/Blank/S.i. Graphics - Varsity Jacket Techpack Template.pdf` |
| 63 | 10.28 | `server-data/production/JK-<order>/FIDELIO_JK-<order>_PRODUCTION_DRAWING.pdf` |
| 64 | 10.28 | `archive/old-reference/server-data/production/JK-<order>/FIDELIO_JK-<order>_PRODUCTION_DRAWING.pdf` |
| 65 | 9.85 | `garment-spec/varsity-mv2-source/working/clo/varsity_mv2_toshitimo.zpac` |
| 66 | 9.85 | `garment-spec/varsity-mv2-source/extracted/zpac/varsity_mv2_toshitimo.zpac` |
| 67 | 9.85 | `garment-spec/jacketek-pattern-v0.1/working/clo-live-design/D-59a2a5aab079/DEV-01/base-garment.zpac` |
| 68 | 9.81 | `archive/old-reference/server-data/jacketek-old-reference.db-wal` |
| 69 | 9.71 | `garment-spec/varsity-mv2-source/original-zips/ZPAC-varsity-mv2-toshitimo.zip` |
| 70 | 9.45 | `node_modules/@esbuild/win32-x64/esbuild.exe` |
| 71 | 9.07 | `node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm` |
| 72 | 8.94 | `node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm` |
| 73 | 8.69 | `node_modules/typescript/lib/typescript.js` |
| 74 | 8.59 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 9 copy 9.ai` |
| 75 | 8.53 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 9 copy 10.ai` |
| 76 | 8.47 | `garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/supplier-build/supplier-tech-pack.html` |
| 77 | 8.39 | `garment-spec/si-graphics-varsity-techpack/Blank/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 9 copy 9.ai` |
| 78 | 7.99 | `archive/old-reference/server-data/production/JK-<order>/FIDELIO_JK-<order>_PRODUCTION_DRAWING.pdf` |
| 79 | 7.98 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 2.ai` |
| 80 | 7.57 | `garment-spec/JACKETEK_MANUFACTURER_INTRODUCTION/JACKETEK_Manufacturer_Introduction_Editable_Source.zip` |
| 81 | 7.52 | `garment-spec/si-graphics-varsity-techpack/Example/Single/SVG/S.i. Graphics - Varsity Jacket Techpack Template_Page 9 copy 9.svg` |
| 82 | 7.46 | `garment-spec/varsity-mv2-source/extracted/obj/varsity_thin_unweld_mv2_toshitimo/varsity_thin_unweld_mv2_toshitimo.obj` |
| 83 | 7.44 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 7.ai` |
| 84 | 7.42 | `node_modules/.vite/deps/@react-three_drei.js.map` |
| 85 | 7.42 | `runtime-assets/embroidery-library/assets/18821bd5-e836-4c5d-9351-a5f6b13c71ea/full.webp` |
| 86 | 7.41 | `server-data/production/JK-<order>/FIDELIO_JK-<order>_PRODUCTION_DRAWING.pdf` |
| 87 | 7.41 | `archive/old-reference/server-data/production/JK-<order>/FIDELIO_JK-<order>_PRODUCTION_DRAWING.pdf` |
| 88 | 7.39 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 5.ai` |
| 89 | 7.39 | `garment-spec/si-graphics-varsity-techpack/Example/Single/SVG/S.i. Graphics - Varsity Jacket Techpack Template_Page 4.svg` |
| 90 | 7.39 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 9 copy 8.ai` |
| 91 | 7.36 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 9 copy.ai` |
| 92 | 7.34 | `archive/old-reference/production-output/FIDELIO_TEST-FIDELIO-001_PRODUCTION_DRAWING.pdf` |
| 93 | 7.32 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 1.ai` |
| 94 | 7.31 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 3.ai` |
| 95 | 7.30 | `garment-spec/si-graphics-varsity-techpack/Blank/Single/SVG/S.i. Graphics - Varsity Jacket Techpack Template_Page 9 copy 9.svg` |
| 96 | 7.30 | `garment-spec/varsity-mv2-source/extracted/obj/varsity_thin_weld_mv2_toshitimo/varsity_thin_weld_mv2_toshitimo.obj` |
| 97 | 6.91 | `runtime-assets/embroidery-library/assets/5e31a0e3-c5ef-4489-a8d2-016254b15dc9/full.webp` |
| 98 | 6.90 | `runtime-assets/embroidery-library/assets/4706491e-96ea-40e4-9569-0c97a178f4fd/full.webp` |
| 99 | 6.72 | `runtime-assets/embroidery-library/assets/d2789944-bbd9-415e-8e8a-0c5e67677589/full.webp` |
| 100 | 6.69 | `garment-spec/si-graphics-varsity-techpack/Blank/Single/AI/S.i. Graphics - Varsity Jacket Techpack Template_Page 9 copy 10.ai` |

## Appendix B — Largest 50 directories (before)

| # | MB | Files | Directory |
|---:|---:|---:|---|
| 1 | 1,662.22 | 4,434 | `runtime-assets/embroidery-library` |
| 2 | 1,531.78 | 3,744 | `runtime-assets/embroidery-library/assets` |
| 3 | 518.60 | 130 | `garment-spec/si-graphics-varsity-techpack` |
| 4 | 391.95 | 912 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION` |
| 5 | 340.91 | 464 | `archive/old-reference` |
| 6 | 325.94 | 63 | `garment-spec/si-graphics-varsity-techpack/Example` |
| 7 | 302.16 | 165 | `garment-spec/varsity-mv2-source` |
| 8 | 293.46 | 214 | `archive/old-reference/server-data` |
| 9 | 272.31 | 835 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION` |
| 10 | 216.57 | 87 | `garment-spec/jacketek-pattern-v0.1` |
| 11 | 215.28 | 69 | `garment-spec/jacketek-pattern-v0.1/working` |
| 12 | 215.28 | 68 | `garment-spec/jacketek-pattern-v0.1/working/clo-live-design` |
| 13 | 215.28 | 68 | `garment-spec/jacketek-pattern-v0.1/working/clo-live-design/D-59a2a5aab079` |
| 14 | 215.28 | 68 | `garment-spec/jacketek-pattern-v0.1/working/clo-live-design/D-59a2a5aab079/DEV-01` |
| 15 | 205.80 | 208 | `archive/old-reference/server-data/production` |
| 16 | 197.81 | 925 | `.git/objects` |
| 17 | 195.53 | 60 | `garment-spec/si-graphics-varsity-techpack/Example/Single` |
| 18 | 188.74 | 63 | `garment-spec/si-graphics-varsity-techpack/Blank` |
| 19 | 155.00 | 5 | `dist/models` |
| 20 | 155.00 | 5 | `public/models` |
| 21 | 153.95 | 20 | `garment-spec/si-graphics-varsity-techpack/Example/Single/AI` |
| 22 | 142.67 | 60 | `garment-spec/si-graphics-varsity-techpack/Blank/Single` |
| 23 | 135.55 | 4 | `server-data/backups` |
| 24 | 134.44 | 16 | `garment-spec/varsity-mv2-source/extracted` |
| 25 | 125.40 | 20 | `garment-spec/si-graphics-varsity-techpack/Blank/Single/AI` |
| 26 | 124.39 | 640 | `runtime-assets/embroidery-library/letter-templates` |
| 27 | 123.10 | 3 | `.git/objects/pack` |
| 28 | 101.10 | 73 | `archive/old-reference/server-data/production/JK-<order>` |
| 29 | 88.45 | 154 | `garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2` |
| 30 | 87.70 | 3 | `garment-spec/varsity-mv2-source/original-zips` |
| 31 | 83.96 | 304 | `garment-spec/JACKETEK_MANUFACTURER_INTRODUCTION` |
| 32 | 75.67 | 11 | `garment-spec/varsity-mv2-source/extracted/obj` |
| 33 | 70.74 | 13 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/04_BLENDER` |
| 34 | 70.46 | 79 | `garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability` |
| 35 | 68.96 | 116 | `garment-spec/varsity-mv2-source/exports` |
| 36 | 67.36 | 33 | `dev-output/production-techpack-samples-2026-12-08` |
| 37 | 65.93 | 37 | `dev-output/R2_CHG06_IMPLEMENTATION` |
| 38 | 65.89 | 33 | `dev-output/R2_CHG06_IMPLEMENTATION/customer-techpack-samples` |
| 39 | 60.77 | 38 | `archive/old-reference/server-data/production/JK-<order>` |
| 40 | 55.26 | 165 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/R2` |
| 41 | 54.37 | 165 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/R3-B` |
| 42 | 54.37 | 165 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/_sensitivity` |
| 43 | 54.37 | 165 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/_sensitivity/R3-B_rib_bending_x8` |
| 44 | 54.26 | 165 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/R3-C` |
| 45 | 54.01 | 165 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/R3-A` |
| 46 | 48.79 | 3 | `garment-spec/varsity-mv2-source/extracted/fbx` |
| 47 | 48.35 | 160 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/R2/blendcache_R2_sim` |
| 48 | 47.57 | 160 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/R3-B/blendcache_R3-B_sim` |
| 49 | 47.57 | 160 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/_sensitivity/R3-B_rib_bending_x8/blendcache_R3-B_sim` |
| 50 | 47.44 | 160 | `garment-spec/JACKETEK_REALISTIC_FIT_SIMULATION/03_SIMULATION/R3-C/blendcache_R3-C_sim` |

## Appendix C — File types (before, top 40 by size)

| Extension | MB | Files |
|---|---:|---:|
| `.webp` | 1,531.62 | 3,764 |
| `.png` | 518.81 | 1,848 |
| `.ai` | 325.95 | 42 |
| `.pdf` | 324.98 | 64 |
| `.db` | 320.49 | 7 |
| `.glb` | 312.69 | 10 |
| `.bphys` | 238.20 | 800 |
| `.zip` | 220.15 | 11 |
| `.obj` | 158.91 | 11 |
| `.pack` | 123.07 | 1 |
| `.json` | 99.26 | 876 |
| `.blend` | 99.08 | 13 |
| `.eps` | 97.00 | 2 |
| `.js` | 96.93 | 6,574 |
| `.svg` | 91.25 | 271 |
| `(none)` | 75.42 | 1,329 |
| `.map` | 71.10 | 1,549 |
| `.jpg` | 68.24 | 238 |
| `.fbx` | 48.65 | 2 |
| `.zprj` | 46.09 | 3 |
| `.html` | 35.32 | 47 |
| `.db-wal` | 30.10 | 2 |
| `.zpac` | 29.56 | 3 |
| `.wasm` | 22.65 | 9 |
| `.blend1` | 22.43 | 6 |
| `.ts` | 17.00 | 3,210 |
| `.ttf` | 15.40 | 139 |
| `.exe` | 9.45 | 1 |
| `.cjs` | 8.11 | 367 |
| `.mjs` | 7.60 | 202 |
| `.node` | 4.53 | 2 |
| `.md` | 4.35 | 627 |
| `.dxf` | 2.72 | 21 |
| `.npz` | 2.59 | 8 |
| `.dst` | 1.99 | 22 |
| `.py` | 1.55 | 104 |
| `.jpeg` | 1.30 | 8 |
| `.mts` | 1.15 | 85 |
| `.tsx` | 0.93 | 140 |
| `.pyc` | 0.80 | 28 |
