// Customer artwork upload — unit tests (node:test).
//   npm run test:upload
// Bundles the website's own TypeScript (format sniffing, the conservative
// white-background check, time limits) with esbuild and runs it on real
// image bytes made with sharp.
import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let M;

before(async () => {
  const esbuild = await import("esbuild");
  const out = await esbuild.build({
    stdin: {
      contents: [
        'export * from "@/features/configurator/embroidery/whiteBackground";',
        'export * from "@/features/configurator/embroidery/imageFormat";',
        'export { withTimeout, UploadError, MAX_PIXELS, MAX_BYTES, WORKING_PX } from "@/features/configurator/embroidery/prepareUpload";',
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    alias: { "@": join(ROOT, "src") },
    logLevel: "silent",
  });
  M = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
});

const FONT = 'font-family="Arial" font-weight="bold"';
const svg = (w, h, body, bg = "") => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${bg}${body}</svg>`);
const WHITE = '<rect width="100%" height="100%" fill="#fff"/>';

/** Encoded bytes → RGBA (what the browser's canvas gives the code). */
async function rgba(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { d: new Uint8ClampedArray(data), w: info.width, h: info.height };
}
const px = (img, x, y) => Array.from(img.d.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4));
const alphaAfter = (img, mask, x, y) => (mask[y * img.w + x] ? 0 : img.d[(y * img.w + x) * 4 + 3]);

describe("white background: removal only where it is safe", () => {
  test("A. JPG, white background, black logo → removable; the logo is kept", async () => {
    const jpg = await sharp(svg(600, 450, `<rect x="175" y="100" width="250" height="250" rx="30" fill="#111"/>`, WHITE)).jpeg({ quality: 85 }).toBuffer();
    const img = await rgba(jpg);
    const v = M.analyzeWhiteBackground(img.d, img.w, img.h);
    assert.equal(v.eligible, true);
    assert.equal(alphaAfter(img, v.mask, 0, 0), 0, "corner removed");
    assert.equal(alphaAfter(img, v.mask, 300, 225), 255, "logo centre kept");
    // Every dark pixel survives.
    for (let p = 0; p < img.w * img.h; p++) if (img.d[p * 4] < 128) assert.equal(v.mask[p], 0);
  });

  test("B. black circle with white text → the white letters are preserved", async () => {
    const img = await rgba(await sharp(svg(500, 500, `<circle cx="250" cy="250" r="190" fill="#000"/><text x="250" y="285" ${FONT} font-size="110" text-anchor="middle" fill="#fff">JK</text>`, WHITE)).png().toBuffer());
    const v = M.analyzeWhiteBackground(img.d, img.w, img.h);
    assert.equal(v.eligible, true);
    // Every white pixel inside the circle is kept.
    let inside = 0;
    for (let y = 0; y < img.h; y++)
      for (let x = 0; x < img.w; x++)
        if (Math.hypot(x - 250, y - 250) < 185 && px(img, x, y)[0] > 240) {
          inside++;
          assert.equal(v.mask[y * img.w + x], 0, `white text pixel ${x},${y} removed`);
        }
    assert.ok(inside > 500, "the test image has white letters");
  });

  test("C. white logo on a dark background → no removal", async () => {
    const img = await rgba(await sharp(svg(500, 400, `<text x="250" y="230" ${FONT} font-size="120" text-anchor="middle" fill="#fff">ACE</text>`, '<rect width="100%" height="100%" fill="#14213d"/>')).jpeg().toBuffer());
    const v = M.analyzeWhiteBackground(img.d, img.w, img.h);
    assert.deepEqual(v, { eligible: false, reason: "edgesNotWhite" });
  });

  test("D. transparent PNG → never touched (its alpha is respected)", async () => {
    const img = await rgba(await sharp(svg(400, 400, `<circle cx="200" cy="200" r="120" fill="#c1121f"/><circle cx="200" cy="200" r="40" fill="#fff"/>`)).png().toBuffer());
    assert.equal(M.hasTransparency(img.d), true);
    assert.deepEqual(M.analyzeWhiteBackground(img.d, img.w, img.h), { eligible: false, reason: "transparency" });
    const b = M.opaqueBounds(img.d, img.w, img.h);
    assert.ok(b && b.w >= 239 && b.w <= 242, "trim only to the supplied artwork");
  });

  test("E. complex photograph → no removal", async () => {
    const w = 400;
    const h = 300;
    const raw = Buffer.alloc(w * h * 3);
    let s = 7;
    const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 3;
        raw[i] = (x * 255) / w + r() * 50;
        raw[i + 1] = 200 + r() * 55;
        raw[i + 2] = (y * 255) / h;
      }
    const img = await rgba(await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg().toBuffer());
    assert.equal(M.analyzeWhiteBackground(img.d, img.w, img.h).eligible, false);
  });

  test("E2. bright photo with a near-white sky reaching some edges → no removal", async () => {
    const img = await rgba(await sharp(svg(500, 400, `<rect y="200" width="500" height="200" fill="#6b8f3a"/>`, '<rect width="100%" height="100%" fill="#f7f7f5"/>')).jpeg().toBuffer());
    assert.deepEqual(M.analyzeWhiteBackground(img.d, img.w, img.h), { eligible: false, reason: "edgesNotWhite" });
  });

  test("F. screenshot: white canvas, centred logo → only the edge-connected canvas is removed", async () => {
    const img = await rgba(await sharp(svg(390, 844, `<g transform="translate(195,422)"><circle r="120" fill="#2a9d8f"/><circle r="80" fill="#fff"/><circle r="45" fill="#e76f51"/></g>`, WHITE)).png().toBuffer());
    const v = M.analyzeWhiteBackground(img.d, img.w, img.h);
    assert.equal(v.eligible, true);
    assert.equal(alphaAfter(img, v.mask, 5, 5), 0);
    assert.equal(alphaAfter(img, v.mask, 195 + 60, 422), 255, "white ring inside the logo kept");
    assert.ok(v.removed > 0.8 && v.removed < 0.97);
  });

  test("G. thin white outlines inside the artwork → preserved", async () => {
    const img = await rgba(await sharp(svg(500, 500, `<rect x="100" y="100" width="300" height="300" fill="#1d3557"/><rect x="130" y="130" width="240" height="240" fill="none" stroke="#fff" stroke-width="2"/><line x1="100" y1="250" x2="400" y2="250" stroke="#fff" stroke-width="1"/>`, WHITE)).png().toBuffer());
    const v = M.analyzeWhiteBackground(img.d, img.w, img.h);
    assert.equal(v.eligible, true);
    for (let y = 102; y < 398; y++)
      for (let x = 102; x < 398; x++) assert.equal(v.mask[y * img.w + x], 0, `pixel inside the artwork ${x},${y} removed`);
  });

  test("a white canvas with nothing on it, or artwork filling the frame → no removal", async () => {
    const blank = await rgba(await sharp(svg(300, 300, "", WHITE)).png().toBuffer());
    assert.deepEqual(M.analyzeWhiteBackground(blank.d, blank.w, blank.h), { eligible: false, reason: "nothingLeft" });
    const full = await rgba(await sharp(svg(300, 300, `<rect x="1" y="1" width="298" height="298" fill="#222"/>`, WHITE)).png().toBuffer());
    assert.equal(M.analyzeWhiteBackground(full.d, full.w, full.h).eligible, false);
  });

  test("a pale yellow (not white) background → no removal", async () => {
    const img = await rgba(await sharp(svg(300, 300, `<circle cx="150" cy="150" r="80" fill="#000"/>`, '<rect width="100%" height="100%" fill="#fff6c8"/>')).png().toBuffer());
    assert.deepEqual(M.analyzeWhiteBackground(img.d, img.w, img.h), { eligible: false, reason: "edgesNotWhite" });
  });

  test("applyMask leaves the input untouched", async () => {
    const img = await rgba(await sharp(svg(100, 100, `<rect x="30" y="30" width="40" height="40" fill="#000"/>`, WHITE)).png().toBuffer());
    const before = Buffer.from(img.d);
    const v = M.analyzeWhiteBackground(img.d, img.w, img.h);
    const out = M.applyMask(img.d, v.mask);
    assert.deepEqual(Buffer.from(img.d), before);
    assert.equal(out[3], 0);
    assert.equal(out[(50 * 100 + 50) * 4 + 3], 255);
  });
});

describe("file format: decided from the bytes", () => {
  test("PNG / JPEG / WebP recognised whatever the reported type", async () => {
    const base = sharp(svg(40, 30, "", WHITE));
    assert.deepEqual(M.sniffImage(await base.clone().png().toBuffer()), { kind: "supported", mime: "image/png" });
    assert.deepEqual(M.sniffImage(await base.clone().jpeg().toBuffer()), { kind: "supported", mime: "image/jpeg" });
    assert.deepEqual(M.sniffImage(await base.clone().webp().toBuffer()), { kind: "supported", mime: "image/webp" });
  });

  test("I. HEIC / HEIF / AVIF recognised and refused at once", () => {
    const ftyp = (major, ...compat) => {
      const b = Buffer.alloc(16 + compat.length * 4 + 16);
      b.writeUInt32BE(16 + compat.length * 4, 0);
      b.write("ftyp", 4, "latin1");
      b.write(major, 8, "latin1");
      compat.forEach((c, i) => b.write(c, 16 + i * 4, "latin1"));
      return new Uint8Array(b);
    };
    assert.deepEqual(M.sniffImage(ftyp("heic", "mif1", "heic")), { kind: "unsupported", name: "HEIC" });
    assert.deepEqual(M.sniffImage(ftyp("mif1", "mif1", "heix")), { kind: "unsupported", name: "HEIC" });
    assert.deepEqual(M.sniffImage(ftyp("avif", "mif1", "avif")), { kind: "unsupported", name: "AVIF" });
    assert.deepEqual(M.sniffImage(new Uint8Array([1, 2, 3, 4, 5, 6])), { kind: "unknown" });
  });

  test("H. pixel size read from the header (JPEG with EXIF orientation, PNG, WebP) — no decode needed", async () => {
    const big = await sharp({ create: { width: 8064, height: 6048, channels: 3, background: "#888" } }).jpeg({ quality: 30 }).withMetadata({ orientation: 6 }).toBuffer();
    assert.deepEqual(M.headerSize(new Uint8Array(big.subarray(0, 256 * 1024))), { width: 8064, height: 6048 });
    assert.ok(8064 * 6048 <= M.MAX_PIXELS, "a 48 MP phone photo is accepted");
    const huge = { width: 16384, height: 12288 };
    assert.ok(huge.width * huge.height > M.MAX_PIXELS, "a 200 MP image is refused before decoding");
    assert.deepEqual(M.headerSize(new Uint8Array(await sharp(svg(123, 45, "", WHITE)).png().toBuffer())), { width: 123, height: 45 });
    assert.deepEqual(M.headerSize(new Uint8Array(await sharp(svg(123, 45, "", WHITE)).webp().toBuffer())), { width: 123, height: 45 });
    assert.deepEqual(M.headerSize(new Uint8Array(await sharp(svg(123, 45, "", WHITE)).webp({ lossless: true }).toBuffer())), { width: 123, height: 45 });
  });
});

describe("time limits: an upload always settles", () => {
  test("a step that never finishes ends as a timeout error", async () => {
    let aborted = false;
    const never = new Promise(() => {});
    await assert.rejects(
      M.withTimeout(never, 30, () => (aborted = true)),
      (e) => e instanceof M.UploadError && e.code === "timeout"
    );
    assert.equal(aborted, true);
  });
  test("results and errors pass through unchanged", async () => {
    assert.equal(await M.withTimeout(Promise.resolve(7), 1000), 7);
    await assert.rejects(M.withTimeout(Promise.reject(new M.UploadError("heic", "x")), 1000), (e) => e.code === "heic");
  });
});

describe("temporary upload diagnostics (server log)", () => {
  const req = { headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Mobile/15E148 Safari/604.1" } };
  const capture = async (fn) => {
    const lines = [];
    const log = console.log;
    console.log = (l) => lines.push(String(l));
    try {
      return { result: await fn(), lines };
    } finally {
      console.log = log;
    }
  };
  test("only whitelisted short fields are logged — never names or image data", async () => {
    const { logUploadDiag } = await import("../../server/uploadDiag.mjs");
    const { result, lines } = await capture(() =>
      logUploadDiag({ s: "FILE_SELECTED", j: "abc123", ms: 4100, size: 2400000, mime: "image/jpeg", name: "IMG_0001 my face.jpg", src: "data:image/png;base64,AAAA", code: "x y z" }, req)
    );
    assert.equal(result, 1);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^\[upload-diag\] \{"s":"FILE_SELECTED","j":"abc123","ms":4100/);
    assert.match(lines[0], /iPhone Version\/26\.6\.2$/);
    assert.doesNotMatch(lines[0], /IMG_0001|base64|x y z|name|src/);
  });
  test("bad stages are dropped, and a flood is capped per minute", async () => {
    const { logUploadDiag } = await import("../../server/uploadDiag.mjs");
    const { lines } = await capture(() => {
      assert.equal(logUploadDiag({ s: "<script>" }, req), 0);
      assert.equal(logUploadDiag(null, req), 0);
      // A batch: one line per valid event, at most 30 per request.
      assert.equal(logUploadDiag({ e: [{ s: "PICKER_OPENED", j: "a" }, { s: "bad stage" }, { s: "FILE_SELECTED", j: "a" }] }, req), 2);
      assert.equal(logUploadDiag({ e: Array.from({ length: 50 }, () => ({ s: "PAGE_VISIBLE" })) }, req), 30);
      let kept = 0;
      for (let i = 0; i < 700; i++) kept += logUploadDiag({ s: "JOB_FINISHED" }, req);
      assert.ok(kept < 600);
    });
    assert.ok(lines.length < 600);
  });
});
