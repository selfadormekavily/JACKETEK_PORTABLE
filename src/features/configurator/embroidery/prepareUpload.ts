import type { EmbroideryImage } from "../model/types";
import { headerSize, sniffImage } from "./imageFormat";
import { analyzeWhiteBackground, applyMask, hasTransparency, opaqueBounds, type WhiteBackgroundVerdict } from "./whiteBackground";

/**
 * CUSTOMER UPLOAD → embroidery artwork, entirely in the browser (nothing is
 * sent to the server until the order is placed).
 *
 * Three files are kept apart:
 *   ORIGINAL   the uploaded file's exact bytes (`image.original`), never
 *              changed — production receives it as *_ORIGINAL.<ext>
 *   WORKING    a capped copy (longest side WORKING_PX, EXIF orientation
 *              applied, aspect kept) as a PNG: what the jacket shows and
 *              the digitizer stitches (`image.src`, size in `processed`)
 *   CLEANED    only if the customer asks for it AND the image passes the
 *              conservative white-background check (whiteBackground.ts):
 *              the working copy with the edge-connected white canvas made
 *              transparent. Offered, never applied automatically.
 *
 * Every step has a time limit, so the promise always settles: READY with
 * the artwork, or an UploadError the panel shows with Retry / Choose another.
 */

/** Longest side of the working copy (plenty for stitching; unchanged from before). */
export const WORKING_PX = 768;
/** The server accepts artwork up to 15 MB per file (server/groupDesign.mjs). */
export const MAX_BYTES = 15 * 1024 * 1024;
/** Decoding needs ~4 bytes per pixel: above this a phone may run out of memory. */
export const MAX_PIXELS = 50_000_000;
/** Time limits, ms. */
export const TIMEOUTS = { header: 10_000, decode: 25_000, read: 25_000, total: 45_000 } as const;

export type UploadStage = "reading" | "processing";

/** Offered white-background cleanup for this upload. */
export type BackgroundOption =
  | { available: true; image: EmbroideryImage; removedShare: number }
  | { available: false; reason: Exclude<WhiteBackgroundVerdict, { eligible: true }>["reason"] };

export type PreparedUpload = {
  /** Default: the artwork as uploaded (working copy, background kept). */
  image: EmbroideryImage;
  background: BackgroundOption;
};

/**
 * Why an upload was refused, as a code the UI turns into a message in the
 * current language (configurator.upload.errors.<code>).
 */
export type UploadErrorCode = "unreadable" | "type" | "heic" | "tooLarge" | "tooManyPixels" | "timeout" | "failed";

export class UploadError extends Error {
  readonly code: UploadErrorCode;
  constructor(code: UploadErrorCode, message: string) {
    super(message);
    this.name = "UploadError";
    this.code = code;
  }
}

/** Settles within `ms`, or rejects with a timeout UploadError (and runs `onTimeout`, e.g. to abort a reader). */
export function withTimeout<T>(work: Promise<T>, ms: number, onTimeout?: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout?.();
      reject(new UploadError("timeout", "Preparing the image took too long."));
    }, ms);
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

function readBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = reader.onabort = () => reject(new UploadError("unreadable", "That image couldn't be read."));
    reader.readAsArrayBuffer(blob);
  });
}

/** The file's exact bytes as a data URL, labelled with its real type. */
function readDataUrl(blob: Blob): { promise: Promise<string>; abort: () => void } {
  const reader = new FileReader();
  const promise = new Promise<string>((resolve, reject) => {
    reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new UploadError("unreadable", "That image couldn't be read.")));
    reader.onerror = reader.onabort = () => reject(new UploadError("unreadable", "That image couldn't be read."));
  });
  reader.readAsDataURL(blob);
  return { promise, abort: () => reader.readyState === 1 && reader.abort() };
}

/**
 * Decodes through an <img> (which applies EXIF orientation in Safari and
 * Chrome, so naturalWidth/Height and drawImage are upright). load/error
 * events only — HTMLImageElement.decode() can stay pending forever in
 * WebKit for some inputs (e.g. SVG), so it is not relied on.
 */
function loadImage(url: string): { promise: Promise<HTMLImageElement>; cancel: () => void } {
  const img = new Image();
  img.decoding = "async";
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new UploadError("unreadable", "That image couldn't be decoded."));
  });
  img.src = url;
  return {
    promise,
    cancel: () => {
      img.onload = img.onerror = null;
      img.removeAttribute("src");
    },
  };
}

function canvas2d(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new UploadError("failed", "No 2D canvas.");
  return { canvas, ctx };
}

/** Frees a canvas' backing store now (iOS keeps a canvas memory budget). */
const release = (c: HTMLCanvasElement) => {
  c.width = 0;
  c.height = 0;
};

type Png = { src: string; widthPx: number; heightPx: number };

/** RGBA pixels → PNG data URL, cropped (with a small margin) to `crop` when given. */
function pngOf(data: Uint8ClampedArray, w: number, h: number, crop?: { x: number; y: number; w: number; h: number } | null): Png {
  const { canvas, ctx } = canvas2d(w, h);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  let out = canvas;
  if (crop && (crop.w !== w || crop.h !== h)) {
    const pad = Math.round(Math.max(crop.w, crop.h) * 0.03) + 1;
    const cropped = canvas2d(crop.w + pad * 2, crop.h + pad * 2);
    cropped.ctx.drawImage(canvas, crop.x, crop.y, crop.w, crop.h, pad, pad, crop.w, crop.h);
    release(canvas);
    out = cropped.canvas;
  }
  const result = { src: out.toDataURL("image/png"), widthPx: out.width, heightPx: out.height };
  release(out);
  if (!result.src.startsWith("data:image/png")) throw new UploadError("failed", "PNG encoding failed.");
  return result;
}

/**
 * Upload → artwork for the jacket. Always settles within TIMEOUTS.total.
 * `onStage` reports progress (reading the file, then processing it).
 */
export function prepareUpload(file: File, onStage?: (stage: UploadStage) => void): Promise<PreparedUpload> {
  const cleanups: (() => void)[] = [];
  const run = async (): Promise<PreparedUpload> => {
    onStage?.("reading");
    if (file.size > MAX_BYTES) throw new UploadError("tooLarge", "That image is too large (max 15 MB).");
    if (file.size === 0) throw new UploadError("unreadable", "The file is empty.");

    // What the file really is (not its name or reported type).
    const head = await withTimeout(readBytes(file.slice(0, 256 * 1024)), TIMEOUTS.header);
    const format = sniffImage(head);
    if (format.kind === "unsupported") throw new UploadError(format.name === "HEIC" ? "heic" : "type", `${format.name} images aren't supported.`);
    if (format.kind !== "supported") throw new UploadError(/hei[cf]/i.test(file.type + file.name) ? "heic" : "type", "Unsupported image type.");
    const mime = format.mime;
    const dims = headerSize(head);
    if (dims && dims.width * dims.height > MAX_PIXELS) throw new UploadError("tooManyPixels", "The image has too many pixels.");

    onStage?.("processing");
    const typed = file.type === mime ? file : new Blob([file], { type: mime });
    const url = URL.createObjectURL(typed);
    cleanups.push(() => URL.revokeObjectURL(url));
    const loading = loadImage(url);
    cleanups.push(loading.cancel);
    const img = await withTimeout(loading.promise, TIMEOUTS.decode);
    const w = img.naturalWidth || img.width || WORKING_PX;
    const h = img.naturalHeight || img.height || WORKING_PX;
    if (w * h > MAX_PIXELS) throw new UploadError("tooManyPixels", "The image has too many pixels.");

    // The working copy: upright, capped, aspect kept.
    const s = Math.min(1, WORKING_PX / Math.max(w, h));
    const ww = Math.max(1, Math.round(w * s));
    const wh = Math.max(1, Math.round(h * s));
    const work = canvas2d(ww, wh);
    work.ctx.imageSmoothingEnabled = true;
    work.ctx.imageSmoothingQuality = "high";
    work.ctx.drawImage(img, 0, 0, ww, wh);
    loading.cancel(); // the full-size decode can go now
    const pixels = work.ctx.getImageData(0, 0, ww, wh).data;
    release(work.canvas);
    if (pixels.length !== ww * wh * 4) throw new UploadError("unreadable", "That image couldn't be decoded.");

    // KEEP ORIGINAL (default). Supplied transparency is respected: only the
    // fully transparent margin is trimmed, nothing else changes.
    const kept = pngOf(pixels, ww, wh, hasTransparency(pixels) ? opaqueBounds(pixels, ww, wh) : null);

    // Offered (never applied here): cleanup of a plain white, edge-connected background.
    const verdict = analyzeWhiteBackground(pixels, ww, wh);
    let cleaned: Png | null = null;
    if (verdict.eligible) {
      const out = applyMask(pixels, verdict.mask);
      cleaned = pngOf(out, ww, wh, opaqueBounds(out, ww, wh));
    }

    // The original file itself, byte for byte (read last: lower peak memory).
    const reading = readDataUrl(typed);
    const originalSrc = await withTimeout(reading.promise, TIMEOUTS.read, reading.abort);
    const original = { src: originalSrc, fileName: file.name, mimeType: mime, widthPx: w, heightPx: h };

    const image = (p: Png): EmbroideryImage => ({
      src: p.src,
      aspect: p.widthPx / p.heightPx,
      processed: { widthPx: p.widthPx, heightPx: p.heightPx },
      original,
    });
    return {
      image: image(kept),
      background: verdict.eligible && cleaned
        ? { available: true, image: image(cleaned), removedShare: verdict.removed }
        : { available: false, reason: verdict.eligible ? "nothingToRemove" : verdict.reason },
    };
  };

  return withTimeout(
    run().catch((e: unknown) => {
      if (e instanceof UploadError) throw e;
      // Browser errors (out of memory, canvas refused…): never a stack trace on screen.
      console.warn("Upload processing failed:", e);
      throw new UploadError("failed", "Processing failed.");
    }),
    TIMEOUTS.total
  ).finally(() => cleanups.forEach((f) => f()));
}
