// Static file responses for the Node server (built site in dist/ and the embroidery library):
// - validators: a weak ETag (size + modification time) and Last-Modified, so a browser that already has
//   a file revalidates it with a 304 (no body) instead of downloading it again. Before this the jacket
//   model (13.8 MB) and every un-hashed file were sent in full on every visit ("no-cache" without validators);
// - compression: text formats (JS, CSS, HTML, JSON, SVG, fonts) are sent Brotli- or gzip-compressed when the
//   browser accepts it. Compressed bytes are cached in memory (bounded), keyed by the file's ETag, so a file is
//   compressed once per change. Already-compressed formats (images, GLB, video) are sent as they are.
// A reverse proxy or CDN in front may do the same again; both are harmless together.
import { createReadStream, readFileSync, statSync } from "node:fs";
import { extname } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".xml", ".webmanifest", ".ttf", ".otf", ".map"]);
/** Files larger than this are streamed uncompressed (none of the site's text files come close). */
const MAX_COMPRESS_BYTES = 16 * 1024 * 1024;
/** In-memory budget for compressed copies (all of dist's JS/CSS/HTML + library.json need a few MB). */
const CACHE_BUDGET = 48 * 1024 * 1024;
const cache = new Map(); // key -> Buffer (insertion order = age)
let cached = 0;

const etagOf = (st) => `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;

function remember(key, buf) {
  if (buf.length > CACHE_BUDGET / 4) return;
  cache.set(key, buf);
  cached += buf.length;
  for (const [k, b] of cache) {
    if (cached <= CACHE_BUDGET) break;
    cache.delete(k);
    cached -= b.length;
  }
}

function pickEncoding(req) {
  const accept = String(req.headers["accept-encoding"] ?? "");
  if (/\bbr\b/.test(accept)) return "br";
  if (/\bgzip\b/.test(accept)) return "gzip";
  return null;
}

function fresh(req, etag, mtimeMs) {
  const inm = req.headers["if-none-match"];
  if (inm) return inm.split(",").some((t) => t.trim() === etag || t.trim() === "*");
  const ims = req.headers["if-modified-since"];
  return ims ? Math.floor(mtimeMs / 1000) <= Math.floor(Date.parse(ims) / 1000) : false;
}

/**
 * Sends `file` with `headers` (Content-Type, Cache-Control…) and `status` (200, or 404 for the not-found
 * page), answering 304 when the browser's copy is current (200 only) and compressing text formats. GET and HEAD only (other methods never reach static files).
 */
export function sendFile(req, res, file, headers, status = 200) {
  const st = statSync(file);
  const etag = etagOf(st);
  const base = { ...headers, ETag: etag, "Last-Modified": new Date(st.mtimeMs).toUTCString() };
  const ext = extname(file).toLowerCase();
  const compressible = COMPRESSIBLE.has(ext) && st.size > 1024 && st.size <= MAX_COMPRESS_BYTES;
  if (compressible) base.Vary = "Accept-Encoding";
  if (status === 200 && fresh(req, etag, st.mtimeMs)) {
    res.writeHead(304, base);
    return res.end();
  }
  const encoding = compressible ? pickEncoding(req) : null;
  if (!encoding) {
    res.writeHead(status, { ...base, "Content-Length": st.size });
    if (req.method === "HEAD") return res.end();
    return createReadStream(file).pipe(res);
  }
  const key = `${file}\0${etag}\0${encoding}`;
  let body = cache.get(key);
  if (!body) {
    const raw = readFileSync(file);
    body =
      encoding === "br"
        ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 6, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
        : gzipSync(raw, { level: 6 });
    remember(key, body);
  }
  res.writeHead(status, { ...base, "Content-Encoding": encoding, "Content-Length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
}
