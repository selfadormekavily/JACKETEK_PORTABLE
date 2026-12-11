/**
 * What an uploaded file really is, from its first bytes — not from its
 * name or the MIME type the phone reports (iOS can hand over an empty
 * type, or a type that doesn't match the bytes). Pure functions, no DOM.
 */

export type SniffedFormat =
  | { kind: "supported"; mime: "image/png" | "image/jpeg" | "image/webp" | "image/gif" | "image/bmp" | "image/svg+xml" }
  /** Recognised, but the configurator can't use it (HEIC/HEIF/AVIF, TIFF). */
  | { kind: "unsupported"; name: "HEIC" | "AVIF" | "TIFF" }
  | { kind: "unknown" };

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, Math.min(to, b.length)));

/** HEIF family brands (iPhone photos are "heic"). */
const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1", "mif2"]);

export function sniffImage(head: Uint8Array): SniffedFormat {
  const b = head;
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a) return { kind: "supported", mime: "image/png" };
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: "supported", mime: "image/jpeg" };
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return { kind: "supported", mime: "image/webp" };
  if (b.length >= 6 && /^GIF8[79]a$/.test(ascii(b, 0, 6))) return { kind: "supported", mime: "image/gif" };
  if (b.length >= 2 && ascii(b, 0, 2) === "BM") return { kind: "supported", mime: "image/bmp" };
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp") {
    // ISO-BMFF: major brand + compatible brands.
    const size = Math.min(b.length, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0 || b.length);
    const brands: string[] = [ascii(b, 8, 12)];
    for (let i = 16; i + 4 <= size; i += 4) brands.push(ascii(b, i, i + 4));
    if (brands.some((x) => x === "avif" || x === "avis")) return { kind: "unsupported", name: "AVIF" };
    if (brands.some((x) => HEIF_BRANDS.has(x))) return { kind: "unsupported", name: "HEIC" };
    return { kind: "unknown" };
  }
  if (b.length >= 4 && ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a)))
    return { kind: "unsupported", name: "TIFF" };
  const text = ascii(b, 0, 256).replace(/^\uFEFF/, "");
  if (/^\s*(<\?xml|<svg|<!--)/i.test(text) && /<svg/i.test(text)) return { kind: "supported", mime: "image/svg+xml" };
  return { kind: "unknown" };
}

/**
 * Pixel size from the file header (PNG, JPEG incl. EXIF-rotated, WebP,
 * GIF, BMP), so a huge photo can be refused before the browser decodes
 * it. Orientation doesn't matter here (only the pixel count is used).
 * null when the header isn't understood — decoding then decides.
 */
export function headerSize(b: Uint8Array): { width: number; height: number } | null {
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u32be = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const u24le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const fmt = sniffImage(b);
  if (fmt.kind !== "supported") return null;
  switch (fmt.mime) {
    case "image/png":
      return b.length >= 24 ? { width: u32be(16), height: u32be(20) } : null;
    case "image/gif":
      return b.length >= 10 ? { width: u16le(6), height: u16le(8) } : null;
    case "image/bmp":
      return b.length >= 26 ? { width: Math.abs(new DataView(b.buffer, b.byteOffset).getInt32(18, true)), height: Math.abs(new DataView(b.buffer, b.byteOffset).getInt32(22, true)) } : null;
    case "image/webp": {
      const chunk = ascii(b, 12, 16);
      if (chunk === "VP8X" && b.length >= 30) return { width: u24le(24) + 1, height: u24le(27) + 1 };
      if (chunk === "VP8 " && b.length >= 30) return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
      if (chunk === "VP8L" && b.length >= 25) {
        const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
        return { width: (v & 0x3fff) + 1, height: ((v >>> 14) & 0x3fff) + 1 };
      }
      return null;
    }
    case "image/jpeg": {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) return null;
        const marker = b[i + 1];
        if (marker === 0xff) {
          i++;
          continue;
        }
        // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC).
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
          return { height: u16be(i + 5), width: u16be(i + 7) };
        if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
          i += 2;
          continue;
        }
        i += 2 + u16be(i + 2);
      }
      return null;
    }
    default:
      return null;
  }
}
