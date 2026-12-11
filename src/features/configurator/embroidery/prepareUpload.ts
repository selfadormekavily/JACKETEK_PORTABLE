import type { EmbroideryImage } from "../model/types";
import { headerSize, sniffImage } from "./imageFormat";
import type { DiagInfo, DiagStage } from "./uploadDiag";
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
 *   CLEANED    only if the customer chooses "Remove white background" AND
 *              the image passes the conservative white-background check
 *              (whiteBackground.ts): the working copy with the edge-connected
 *              white canvas made transparent. Checked only on request, after
 *              the artwork is already on the jacket; applied only on Apply.
 *
 * The critical path is select → decode → working copy → jacket: no
 * background analysis in it. Every step has a time limit, so the promise
 * always settles: READY with the artwork, or an UploadError the panel shows
 * with Retry / Choose another.
 */

/** Longest side of the working copy (plenty for stitching; unchanged from before). */
export const WORKING_PX = 768;
/** The server accepts artwork up to 15 MB per file (server/groupDesign.mjs). */
export const MAX_BYTES = 15 * 1024 * 1024;
/** Decoding needs ~4 bytes per pixel: above this a phone may run out of memory. */
export const MAX_PIXELS = 50_000_000;
/** Time limits, ms. */
export const TIMEOUTS = { header: 10_000, decode: 20_000, read: 20_000, total: 35_000, background: 15_000 } as const;

export type UploadStage = "reading" | "processing";

/** Offered white-background cleanup for this upload. */
export type BackgroundOption =
  | { available: true; image: EmbroideryImage; removedShare: number }
  | { available: false; reason: Exclude<WhiteBackgroundVerdict, { eligible: true }>["reason"] | "failed" };

export type PreparedUpload = {
  /** The artwork as uploaded (working copy, background kept). */
  image: EmbroideryImage;
  /** The upload has its own transparency (kept as supplied; no cleanup offered). */
  transparent: boolean;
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

/** Fully loads an image URL (load/error events, with a time limit). */
async function decoded(url: string, ms: number): Promise<{ img: HTMLImageElement; cancel: () => void }> {
  const loading = loadImage(url);
  try {
    return { img: await withTimeout(loading.promise, ms, loading.cancel), cancel: loading.cancel };
  } catch (e) {
    loading.cancel();
    throw e;
  }
}

/** Draws `img` at w×h and reads its pixels (throws if the device refuses the canvas). */
function pixelsOf(img: HTMLImageElement, w: number, h: number): Uint8ClampedArray {
  const work = canvas2d(w, h);
  try {
    work.ctx.imageSmoothingEnabled = true;
    work.ctx.imageSmoothingQuality = "high";
    work.ctx.drawImage(img, 0, 0, w, h);
    const pixels = work.ctx.getImageData(0, 0, w, h).data;
    if (pixels.length !== w * h * 4) throw new UploadError("unreadable", "That image couldn't be decoded.");
    return pixels;
  } finally {
    release(work.canvas);
  }
}

/** Working-copy sizes to try, largest first (smaller ones only if a phone refuses the canvas). */
const WORKING_SIZES = [WORKING_PX, 512, 320] as const;

export type UploadProgress = {
  /** READING_FILE → PROCESSING, for the button label. */
  onStage?: (stage: UploadStage) => void;
  /** Temporary diagnostics (uploadDiag.ts): one call per pipeline stage. */
  probe?: (stage: DiagStage, info?: DiagInfo) => void;
};

/**
 * Upload → artwork for the jacket, KEEP ORIGINAL: no background analysis or
 * removal happens here (that runs only when the customer asks — see
 * checkWhiteBackground). Always settles within TIMEOUTS.total.
 */
export function prepareUpload(file: File, { onStage, probe }: UploadProgress = {}): Promise<PreparedUpload> {
  const cleanups: (() => void)[] = [];
  const run = async (): Promise<PreparedUpload> => {
    onStage?.("reading");
    probe?.("FILE_METADATA_READ", { size: file.size, mime: file.type || "none" });
    if (file.size > MAX_BYTES) throw new UploadError("tooLarge", "That image is too large (max 15 MB).");
    if (file.size === 0) throw new UploadError("unreadable", "The file is empty.");

    // What the file really is (not its name or reported type).
    const head = await withTimeout(readBytes(file.slice(0, 256 * 1024)), TIMEOUTS.header);
    const format = sniffImage(head);
    const dims = headerSize(head);
    probe?.("ARRAYBUFFER_READ", { mime: format.kind === "supported" ? format.mime : format.kind === "unsupported" ? format.name : "unknown", w: dims?.width, h: dims?.height });
    if (format.kind === "unsupported") throw new UploadError(format.name === "HEIC" ? "heic" : "type", `${format.name} images aren't supported.`);
    if (format.kind !== "supported") throw new UploadError(/hei[cf]/i.test(file.type + file.name) ? "heic" : "type", "Unsupported image type.");
    const mime = format.mime;
    if (dims && dims.width * dims.height > MAX_PIXELS) throw new UploadError("tooManyPixels", "The image has too many pixels.");

    onStage?.("processing");
    const typed = file.type === mime ? file : new Blob([file], { type: mime });
    // Revoked only after the image has loaded and been drawn (finally, below).
    const url = URL.createObjectURL(typed);
    cleanups.push(() => URL.revokeObjectURL(url));
    probe?.("OBJECT_URL_CREATED");
    probe?.("IMAGE_DECODE_START");
    const { img, cancel } = await decoded(url, TIMEOUTS.decode);
    cleanups.push(cancel);
    const w = img.naturalWidth || img.width || WORKING_PX;
    const h = img.naturalHeight || img.height || WORKING_PX;
    probe?.("IMAGE_DECODE_DONE", { w, h });
    // <img> applies EXIF orientation: a portrait phone photo whose header says landscape comes out upright.
    probe?.("ORIENTATION_NORMALIZED", { w, h, code: dims && dims.width !== dims.height && dims.width > dims.height !== w > h ? "rotated" : "as-stored" });
    if (w * h > MAX_PIXELS) throw new UploadError("tooManyPixels", "The image has too many pixels.");

    // The working copy: upright, capped, aspect kept. A phone that refuses
    // the canvas gets a smaller copy rather than no artwork.
    let kept: Png | null = null;
    let transparent = false;
    let lastError: unknown = null;
    for (const side of WORKING_SIZES) {
      const s = Math.min(1, side / Math.max(w, h));
      const ww = Math.max(1, Math.round(w * s));
      const wh = Math.max(1, Math.round(h * s));
      try {
        const pixels = pixelsOf(img, ww, wh);
        // Supplied transparency is respected: only the fully transparent margin is trimmed.
        transparent = hasTransparency(pixels);
        kept = pngOf(pixels, ww, wh, transparent ? opaqueBounds(pixels, ww, wh) : null);
        break;
      } catch (e) {
        lastError = e;
        probe?.("PREVIEW_RETRY_SMALLER", { w: ww, h: wh });
      }
    }
    cancel(); // the full-size decode can go now
    if (!kept) throw lastError instanceof UploadError ? lastError : new UploadError("failed", "Processing failed.");
    probe?.("PREVIEW_CREATED", { w: kept.widthPx, h: kept.heightPx });

    // The original file itself, byte for byte (read last: lower peak memory).
    const reading = readDataUrl(typed);
    const originalSrc = await withTimeout(reading.promise, TIMEOUTS.read, reading.abort);
    probe?.("ORIGINAL_READ", { size: file.size });
    const original = { src: originalSrc, fileName: file.name, mimeType: mime, widthPx: w, heightPx: h };
    return {
      image: { src: kept.src, aspect: kept.widthPx / kept.heightPx, processed: { widthPx: kept.widthPx, heightPx: kept.heightPx }, original },
      transparent,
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

/**
 * ONLY when the customer chooses "Remove white background", after the
 * artwork is already on the jacket: the conservative white-background check
 * on the working copy (whiteBackground.ts), and the cleaned copy if it passes.
 * Never throws: anything unexpected means "not offered" (keep original).
 */
export async function checkWhiteBackground(image: EmbroideryImage): Promise<BackgroundOption> {
  let cancel: (() => void) | null = null;
  try {
    const loaded = await decoded(image.src, TIMEOUTS.background);
    cancel = loaded.cancel;
    const w = loaded.img.naturalWidth;
    const h = loaded.img.naturalHeight;
    if (!w || !h) return { available: false, reason: "failed" };
    const pixels = pixelsOf(loaded.img, w, h);
    cancel();
    const verdict = analyzeWhiteBackground(pixels, w, h);
    if (!verdict.eligible) return { available: false, reason: verdict.reason };
    const out = applyMask(pixels, verdict.mask);
    const cleaned = pngOf(out, w, h, opaqueBounds(out, w, h));
    return {
      available: true,
      removedShare: verdict.removed,
      image: { ...image, src: cleaned.src, aspect: cleaned.widthPx / cleaned.heightPx, processed: { widthPx: cleaned.widthPx, heightPx: cleaned.heightPx } },
    };
  } catch (e) {
    console.warn("White-background check failed:", e);
    return { available: false, reason: "failed" };
  } finally {
    cancel?.();
  }
}
