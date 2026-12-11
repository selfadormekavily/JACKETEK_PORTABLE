// TEMPORARY (2026-12, iPhone Photo Library upload investigation).
// Stage timings from the customer embroidery upload (src/features/configurator/
// embroidery/uploadDiag.ts), written to the service log as one line each:
//   journalctl -u jacketek | grep upload-diag
// Only whitelisted short fields are kept: stage, job id, ms, build, size,
// MIME, dimensions, code. No image data, file names or personal data.
// Remove with the client module once the investigation ends.

const STAGE = /^[A-Z0-9_]{3,40}$/;
const SHORT = /^[\w.+/-]{1,60}$/;
const PER_MINUTE = 600;

let windowStart = 0;
let inWindow = 0;

const num = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e12 ? Math.round(v) : undefined);
const str = (v) => (typeof v === "string" && SHORT.test(v) ? v : undefined);

/** Logs a batch ({ e: [event…] }, at most 30) or one event; returns how many were logged. */
export function logUploadDiag(body, req) {
  const events = Array.isArray(body?.e) ? body.e.slice(0, 30) : [body];
  let logged = 0;
  for (const event of events) if (logOne(event, req)) logged++;
  return logged;
}

function logOne(body, req) {
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    inWindow = 0;
  }
  if (++inWindow > PER_MINUTE) return false;
  if (!body || typeof body !== "object" || typeof body.s !== "string" || !STAGE.test(body.s)) return false;
  const event = {
    s: body.s,
    j: str(body.j),
    ms: num(body.ms),
    b: str(body.b),
    size: num(body.size),
    mime: str(body.mime),
    w: num(body.w),
    h: num(body.h),
    code: str(body.code),
  };
  const ua = String(req.headers["user-agent"] ?? "");
  // The browser family only (e.g. "iPhone OS 18_7 … Version/26.6.2 … Safari"), never more.
  const device = (ua.match(/\((iPhone|iPad|Android|Macintosh|Windows)[^;)]*/)?.[1] ?? "other") + " " + (ua.match(/(?:Version|CriOS|Chrome|FxiOS|Instagram|FBAV)\/[\d.]+/)?.[0] ?? "");
  console.log(`[upload-diag] ${JSON.stringify(event)} ${device.trim()}`);
  return true;
}
