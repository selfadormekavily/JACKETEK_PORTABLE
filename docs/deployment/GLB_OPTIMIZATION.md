# 3D jacket and embroidery web optimization (production-launch-v1, 2026-12-10)

## 3D jacket (GLB)

| | File | Size |
|---|---|---|
| Original (master, kept in the repo, **not deployed**) | `public/models/fidelio_varsity_v09.glb` | 13.77 MB (14,439,564 B) |
| Optimized (what the site loads) | `public/models/fidelio_varsity_v09.web-8ba4dd4524.glb` | **2.76 MB** (2,898,532 B) |
| Reduction | | **−10.99 MB, −79.9 %** |

What changed:

| Part | Original | Optimized |
|---|---|---|
| Geometry (49,796 vertices, 5 primitives) | float32, 1.49 MB | same float32 values, byte for byte; meshopt stream compression (EXT_meshopt_compression, no quantization) 1.33 MB |
| Normal map (the only texture, shared by all 5 materials) | 4096² PNG, 12.28 MB | 2048² **lossless** WebP (EXT_texture_webp), 1.43 MB (−88 %) |
| GPU memory for the texture | ~89 MB | ~22 MB |

Both extensions are decoded by three.js's GLTFLoader as already used through drei's `useGLTF` (the meshopt decoder is bundled; no CDN). WebP needs Safari 14+ / any current browser.

### Variants tested

| Variant | GLB | Normal-map angular error vs original (mean / pixels > 2°) |
|---|---|---|
| A meshopt + original PNG | 13.05 MB | 0 |
| B 4096 lossless WebP | 8.81 MB | 0 (bit-identical) |
| C 4096 near-lossless WebP | 4.85 MB | 0.44° / 0.02 % |
| D 4096 lossy WebP q90 | 2.26 MB | 1.53° / 27.7 % (chroma subsampling bends normals) — rejected |
| **E 2048 lossless WebP** | **2.76 MB** | 1.35° / 26 % in texel space (downscale) — chosen after render QA |
| F 2048 lossy q90 | 1.43 MB | 1.83° / 33.6 % — rejected |
| G 4096 lossy q85 | 1.63 MB | 1.69° / 32 % — rejected |

### Visual QA

Real configurator, headless Edge (SwiftShader), identical camera / lighting / viewport / garment per scene; the GLB was swapped by request interception (the served file was never changed). Scenes: desktop 1440×900 and mobile 390×844 @3×, light (ivory), dark (black) and navy/white garments, normal view and maximum zoom; embroidery on the optimized model (sleeve number, anime sleeve art, back design, letters).

Render noise floor: a **bit-identical** texture (variant B) differs from the original renders by the same amount as C and E (e.g. desktop light normal view PSNR 47.0 dB vs 46.9 dB for E; mobile dark zoom 52.2 vs 51.6). At normal viewing distance E is indistinguishable from the original. At maximum close zoom on ivory felt the felt grain is very slightly softer on side-by-side crops; ribs, seams, snaps, leather and felt read the same.

Fallback if the owner prefers zero texture resampling: variant C (4.85 MB, −65 %).

Rebuild: `tools` script in the session scratch (gltf-transform 4 + sharp): read master → normal map `sharp.resize(2048, lanczos3).webp({ lossless: true, effort: 6 })` → `EXT_texture_webp` (required) + `EXT_meshopt_compression` (method QUANTIZE = stream only, no quantization) → write → name `fidelio_varsity_v09.web-<sha256[0:10]>.glb` → update `src/three/assets.ts`.

Caching: names matching `*.web-<hash>.glb` are served `Cache-Control: public, max-age=31536000, immutable` (server/index.mjs). A new export gets a new name, so no CDN purge is needed.

## Embroidery library: web display copies

The library (1,866 designs, 1,490 MB of design files) stays the MASTER and is never written. `scripts/deployment/build-display-library.mjs` writes ≤1024 px WebP copies (alpha at full quality) to `runtime-assets/embroidery-library-display/` (`EMBROIDERY_DISPLAY_DIR` on the server).

| | Result |
|---|---|
| Display copies written | 707 |
| Already ≤ 1024 px (served as is) | 309 |
| Copy < 15 % smaller (original served) | 850 |
| Average file per placed design | 837 KB → **224 KB (−73 %)** |
| Whole display set | 398 MB (vs 1,490 MB) |
| Example: number design 4d170dad | 2,996 KB → 300 KB |

How it is used: the browser shows `/embroidery-library/assets/<id>/display.webp` (3D stitch preview, small thumbnails; `displaySrc()` in `src/features/configurator/library/library.ts`). The server answers with the copy, or with the design's own file when there is none. **Orders keep `full.*`** (verified in a saved design), and production / Tech Packs / digitizing read the full master (`server/libraryAssets.mjs`, unchanged). Front Letters and recoloured designs are still built from the master.

Visual QA: sleeve number and anime art rendered from master vs display copy, identical camera: identical at zone view; at 4× magnification outlines and colours are identical, the satin relief pattern differs very slightly. A smaller texture also means less work building the stitch maps in the browser (1024² instead of 1920² pixels).

## Mobile network test (390×844 phone, cold cache, package server, CDP throttling)

| Network | Homepage MB before → after | 3D jacket downloaded before → after | First paint |
|---|---|---|---|
| Fast 4G (9 Mbps, 60 ms) | 15.5 → 4.6 | 15.5 s → **5.4 s** | 0.4–0.5 s both |
| 4G (4 Mbps, 100 ms) | 15.5 → 4.6 | 33.3 s → **10.1 s** | 0.5 s both |
| Slow mobile (1.6 Mbps, 150 ms) | 15.5 → 4.5 | 82.6 s → **24.4 s** | 0.7 s both |

Configurator after the homepage: 0.05 MB (everything cached). The page text and controls paint in under a second on every profile; the jacket appears when its file arrives.
