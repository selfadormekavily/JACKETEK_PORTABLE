/**
 * TEMPORARY upload diagnostics (2026-12, iPhone Photo Library investigation).
 *
 * Each stage of a customer upload is reported to /api/diag/upload with the
 * time since the job started, so a real phone's run can be followed in the
 * server log. Only stage names, timings, byte size, MIME type and pixel
 * dimensions are sent — never image contents, file names or personal data.
 *
 * A sessionStorage marker survives a page reload but not a closed tab: if the
 * page comes back while a job was still open, the reload is reported with the
 * last stage reached (Safari restarting the page, e.g. under memory pressure).
 *
 * Remove this file, its callers and the server route once the investigation ends.
 */

export type DiagStage =
  | "PICKER_OPENED"
  | "PICKER_CANCELLED"
  | "FILE_SELECTED"
  | "FILE_METADATA_READ"
  | "ARRAYBUFFER_READ"
  | "OBJECT_URL_CREATED"
  | "IMAGE_DECODE_START"
  | "IMAGE_DECODE_DONE"
  | "ORIENTATION_NORMALIZED"
  | "PREVIEW_CREATED"
  | "PREVIEW_RETRY_SMALLER"
  | "ORIGINAL_READ"
  | "STATE_UPDATED"
  | "3D_TEXTURE_READY"
  | "3D_TEXTURE_ERROR"
  | "3D_TEXTURE_TIMEOUT"
  | "EMBROIDERY_PREVIEW_READY"
  | "BACKGROUND_CHECK_START"
  | "BACKGROUND_CHECK_DONE"
  | "JOB_FINISHED"
  | "JOB_ERROR"
  | "JOB_TIMEOUT"
  | "JOB_CANCELLED"
  | "PAGE_HIDDEN"
  | "PAGE_VISIBLE"
  | "PAGE_RELOADED_DURING_JOB";

export type DiagInfo = {
  /** File size, bytes. */
  size?: number;
  /** MIME type (reported by the browser, or sniffed from the bytes). */
  mime?: string;
  w?: number;
  h?: number;
  /** Error code, or a short machine note (never user content). */
  code?: string;
};

export type DiagJob = { id: string; t0: number };

const ENDPOINT = "/api/diag/upload";
const MARKER = "jk-upload-diag";
/** Which build is running on the phone (this chunk's hashed file name). */
const BUILD = (() => {
  try {
    return new URL(import.meta.url).pathname.split("/").pop()?.slice(0, 60) ?? "";
  } catch {
    return "";
  }
})();
const ENDS: readonly DiagStage[] = ["JOB_FINISHED", "JOB_ERROR", "JOB_TIMEOUT", "JOB_CANCELLED", "PICKER_CANCELLED"];

let active: DiagJob | null = null;

// Events are batched (one small request per flush, not one per stage: separate
// back-to-back beacons were being dropped). Flushed at once when the picker
// opens, a file arrives, a job ends or the page is hidden; otherwise shortly.
const FLUSH_NOW: readonly DiagStage[] = ["PICKER_OPENED", "FILE_SELECTED", "PAGE_HIDDEN", "PAGE_RELOADED_DURING_JOB"];
const MAX_BATCH = 30;
const queue: Record<string, unknown>[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  while (queue.length) post({ e: queue.splice(0, MAX_BATCH) });
}

function enqueue(event: Record<string, unknown>, now: boolean) {
  queue.push(event);
  if (now || queue.length >= MAX_BATCH) flush();
  else if (!flushTimer) flushTimer = setTimeout(flush, 800);
}

function post(payload: Record<string, unknown>) {
  try {
    const body = JSON.stringify(payload);
    // keepalive fetch (survives page hide); a beacon only where fetch is missing or refuses.
    const beacon = () => typeof navigator !== "undefined" && navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }));
    if (typeof fetch === "undefined") return void beacon();
    void fetch(ENDPOINT, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true, credentials: "omit" }).catch(beacon);
  } catch {
    // Diagnostics never affect the upload.
  }
}

function mark(job: DiagJob, stage: DiagStage) {
  try {
    if (ENDS.includes(stage)) sessionStorage.removeItem(MARKER);
    else sessionStorage.setItem(MARKER, JSON.stringify({ j: job.id, s: stage, at: Date.now() }));
  } catch {
    // Private mode / storage full: no marker.
  }
}

/** Reports one stage of `job`. */
export function diag(job: DiagJob | null, stage: DiagStage, info: DiagInfo = {}) {
  if (!job) return;
  const ms = Math.round(performance.now() - job.t0);
  // Only the open job's pipeline stages leave a reload marker (not page
  // visibility, not late 3D reports after the job ended).
  if (active === job && stage !== "PAGE_HIDDEN" && stage !== "PAGE_VISIBLE") mark(job, stage);
  const end = ENDS.includes(stage);
  if (end && active === job) active = null;
  enqueue({ j: job.id, s: stage, ms, b: BUILD, ...info }, end || FLUSH_NOW.includes(stage));
  if (import.meta.env.DEV) console.info(`[upload] ${job.id} +${ms}ms ${stage}`, info);
}

/** A new job (from the moment the photo picker is opened). */
export function newJob(): DiagJob {
  const id = Math.random().toString(36).slice(2, 10);
  const job = { id, t0: performance.now() };
  active = job;
  return job;
}

/** The job still open, if any. */
export const activeJob = () => active;

// The page hidden / shown while a job is open (app switch, picker, lock screen).
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (active) diag(active, document.visibilityState === "hidden" ? "PAGE_HIDDEN" : "PAGE_VISIBLE");
    if (document.visibilityState === "hidden") flush();
  });
  window.addEventListener("pagehide", flush);
}

/**
 * Called once when the upload panel mounts: a marker left by an unfinished
 * job means the page restarted during it.
 */
export function reportReloadDuringJob() {
  try {
    const raw = sessionStorage.getItem(MARKER);
    if (!raw) return;
    sessionStorage.removeItem(MARKER);
    const m = JSON.parse(raw) as { j?: string; s?: string; at?: number };
    if (!m.j || !m.at || Date.now() - m.at > 30 * 60_000) return;
    enqueue({ j: m.j, s: "PAGE_RELOADED_DURING_JOB", ms: Date.now() - m.at, b: BUILD, code: String(m.s ?? "").slice(0, 40) }, true);
  } catch {
    // Nothing to report.
  }
}

// The 3D jacket: which artwork the open job is waiting to see on the jacket.
let expected: { job: DiagJob; src: string } | null = null;

export function expectOnJacket(job: DiagJob | null, src: string) {
  expected = job ? { job, src } : null;
}

/** The jacket viewer's progress for an image `src` (reported only for the open job's artwork). */
export function jacketProgress(src: string, stage: "3D_TEXTURE_READY" | "3D_TEXTURE_ERROR" | "3D_TEXTURE_TIMEOUT" | "EMBROIDERY_PREVIEW_READY") {
  if (!expected || expected.src !== src) return;
  const { job } = expected;
  if (stage !== "3D_TEXTURE_READY") expected = null;
  diag(job, stage);
}
