/**
 * CONSERVATIVE WHITE-BACKGROUND CLEANUP for uploaded embroidery artwork.
 *
 * Not object segmentation. It only ever removes a plain white / near-white
 * canvas that surrounds the artwork and touches the image edges:
 *
 *   1. the image must be fully opaque (supplied transparency is respected:
 *      such an image is never touched)
 *   2. its outer frame and all four corners must be near-white — almost
 *      without exception
 *   3. starting ONLY from the edges, the connected near-white region is
 *      flood-filled (4-connected); nothing else is ever removed
 *   4. sanity checks on the result (something left, not almost everything
 *      removed, artwork not running off the edges)
 *
 * White that is not connected to the edges through near-white pixels —
 * white letters inside a black badge, highlights, thin white outlines
 * inside the artwork — is kept, always. If any check fails the answer is
 * "not eligible" and the image stays exactly as uploaded: a background
 * left white is acceptable, erased artwork is not.
 *
 * Pure functions on RGBA bytes (no DOM), so they are unit-tested in Node.
 */

export const WHITE_BG = {
  /** Every channel at least this bright … */
  minChannel: 236,
  /** … and nearly grey (max − min channel), so pale colours aren't "white". */
  maxChroma: 14,
  /** Opaque enough to be a painted background (else: the file has transparency). */
  opaqueAlpha: 250,
  /** Outer frame width sampled, px. */
  frame: 2,
  /** Share of frame pixels that must be near-white. */
  frameWhiteShare: 0.995,
  /** Corner patches (px square) that must be entirely near-white. */
  corner: 6,
  /** Removed share must be within these bounds. */
  minRemoved: 0.03,
  maxRemoved: 0.97,
  /** Artwork left must cover at least this share of the image. */
  minKept: 0.005,
} as const;

export type WhiteBackgroundVerdict =
  | { eligible: true; removed: number; mask: Uint8Array }
  | {
      eligible: false;
      reason: "transparency" | "edgesNotWhite" | "nothingToRemove" | "nothingLeft" | "tooSmall";
    };

const isWhite = (d: Uint8ClampedArray | Uint8Array, i: number) => {
  const r = d[i];
  const g = d[i + 1];
  const b = d[i + 2];
  const lo = Math.min(r, g, b);
  return lo >= WHITE_BG.minChannel && Math.max(r, g, b) - lo <= WHITE_BG.maxChroma && d[i + 3] >= WHITE_BG.opaqueAlpha;
};

/** True when any pixel is noticeably transparent (the artist supplied alpha). */
export function hasTransparency(d: Uint8ClampedArray | Uint8Array): boolean {
  for (let i = 3; i < d.length; i += 4) if (d[i] < WHITE_BG.opaqueAlpha) return true;
  return false;
}

/**
 * Decide whether the image has a removable plain-white background, and
 * which pixels it is (mask: 1 = edge-connected white background).
 */
export function analyzeWhiteBackground(d: Uint8ClampedArray | Uint8Array, w: number, h: number): WhiteBackgroundVerdict {
  if (w < 16 || h < 16) return { eligible: false, reason: "tooSmall" };
  if (hasTransparency(d)) return { eligible: false, reason: "transparency" };

  // Corners: entirely near-white.
  const c = Math.min(WHITE_BG.corner, Math.floor(w / 4), Math.floor(h / 4));
  for (const [x0, y0] of [[0, 0], [w - c, 0], [0, h - c], [w - c, h - c]] as const)
    for (let y = y0; y < y0 + c; y++) for (let x = x0; x < x0 + c; x++) if (!isWhite(d, (y * w + x) * 4)) return { eligible: false, reason: "edgesNotWhite" };

  // Outer frame: (almost) entirely near-white.
  const f = WHITE_BG.frame;
  let frame = 0;
  let white = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x >= f && x < w - f && y >= f && y < h - f) {
        x = w - f - 1; // jump to the right edge band
        continue;
      }
      frame++;
      if (isWhite(d, (y * w + x) * 4)) white++;
    }
  if (white < frame * WHITE_BG.frameWhiteShare) return { eligible: false, reason: "edgesNotWhite" };

  // Flood fill from the edges only, through near-white pixels only.
  const mask = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  const seed = (p: number) => {
    if (!mask[p] && isWhite(d, p * 4)) {
      mask[p] = 1;
      stack[top++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (top) {
    const p = stack[--top];
    const x = p % w;
    if (x > 0) seed(p - 1);
    if (x < w - 1) seed(p + 1);
    if (p >= w) seed(p - w);
    if (p < w * (h - 1)) seed(p + w);
  }

  let removed = 0;
  for (let p = 0; p < mask.length; p++) removed += mask[p];
  const share = removed / mask.length;
  if (share < WHITE_BG.minRemoved) return { eligible: false, reason: "nothingToRemove" };
  if (share > WHITE_BG.maxRemoved || 1 - share < WHITE_BG.minKept) return { eligible: false, reason: "nothingLeft" };
  return { eligible: true, removed: share, mask };
}

/** A copy of the pixels with the masked background made transparent (the input is not changed). */
export function applyMask(d: Uint8ClampedArray | Uint8Array, mask: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(d);
  for (let p = 0; p < mask.length; p++) if (mask[p]) out[p * 4 + 3] = 0;
  return out;
}

/** Bounding box of pixels with any opacity, or null when there are none. */
export function opaqueBounds(d: Uint8ClampedArray | Uint8Array, w: number, h: number) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}
