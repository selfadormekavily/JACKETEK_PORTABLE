#!/usr/bin/env node
// JACKETEK server: order persistence, the protected admin API and
// server-side Production PDF generation. In production it also serves the
// built website (dist/). Node built-ins only.
//
//   node server/index.mjs     settings from the environment or .env.local / .env:
//     ADMIN_KEY  the admin sign-in key (16+ characters)   PORT  default 8787
//     DATA_DIR   default ./server-data (database + PDFs)
//
// Public:  POST /api/orders                 — checkout places an order with its 50 % deposit due
//                                            (cash: a payment QR for the Book Center cashier; Qi Card:
//                                            the transfer screenshot stored for review — server/payments.mjs)
// The order's owner (their account, or the browser that placed it — server/ownership.mjs):
//          GET  /api/orders/:id              — the order's current status (+ its payment QR / receipts)
//          POST /api/orders/:id/payment/receipt — a new transfer screenshot after a rejected one
// Cash payment point (the cashier's phone; the QR is the key, the PIN confirms):
//          GET  /api/cash-payment/verify/:token          — the order and the deposit to collect
//          GET  /api/cash-payment/reference/:reference   — the same, from the typed PAY-XXXXXX reference
//          POST /api/cash-payment/verify/:token/confirm  {pin} — record the cash deposit (once)
// Support chat (server/support.mjs; the caller's own thread only):
//          GET  /api/support                 — my conversation + unread count
//          POST /api/support/messages        — send a message (creates the conversation)
//          POST /api/support/read            — mark replies read
// Accounts (server/auth.mjs; HttpOnly session cookie):
//          GET  /api/auth/session            — the signed-in customer, or null
//          POST /api/auth/signup             — create an account (email OR phone + password)
//          POST /api/auth/login              — log in with email OR phone + password
//          POST /api/auth/logout             — end this browser's session
// Group orders (server/groupRoutes.mjs; signed-in customers): /api/groups/…
// Admin (session cookie from POST /api/admin/login {key}):
//          GET  /api/admin/session                        — signed in?
//          POST /api/admin/logout
//          GET  /api/admin/orders                         — list
//          GET  /api/admin/payments                       — deposits / ledger overview
//          GET  /api/admin/orders/:id/payment             — one order's ledger
//          POST /api/admin/orders/:id/payment/(approve|reject|balance)
//          GET  /api/admin/orders/:id/receipts/:receiptId — a transfer screenshot (admin only)
//          GET  /api/admin/support[/:threadId]            — support inbox; POST …/:threadId/(messages|status)
//          GET  /api/admin/orders/:id                     — one order + measurements + its PDFs
//          POST /api/admin/orders/:id/production-pdf      — generate / regenerate
//          GET  /api/admin/orders/:id/production-pdf/:file — download (?inline=1 to open)
//          GET  /api/admin/orders/:id/embroidery/:designId/(preview.svg|design.dst|metadata.json)
//          POST /api/admin/orders/:id/rfq {line}          — generate the next RFQ Tech Pack revision
//          GET  /api/admin/orders/:id/rfq/:line/latest.pdf — download the latest RFQ (?inline=1 to open)
//          POST /api/admin/techpack/development {config}  — development tech pack of the live design (DEV-NN)
//          GET  /api/admin/techpack/development/:designId/:revision/pdf — download it (?inline=1 to open)
//                                                          — auto-digitized embroidery (prototype)
//
// Nothing is ever sent to a supplier: the admin downloads the PDF.
import "./env.mjs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { generateProductionPdf, MissingOrderDataError } from "../scripts/production-pdf.mjs";
import { AuthError, checkSameSite, currentUser, logIn, logOut, publicUser, signUp } from "./auth.mjs";
import { digitizeOrder } from "./digitize.mjs";
import { isLibraryTraversal, LIBRARY_URL, servableLibraryFile } from "./embroideryLibrary.mjs";
import { createOrder, DATA_DIR, db, DB_PATH, getDesign, getOrder, getProduction, listDesigns, listOrders, ORDER_ID, productionDir, saveDesign, saveProduction } from "./orders.mjs";
import { designIdOf, generateRFQTechPack, latestRfq, PDF_NAME as RFQ_PDF, RfqError, SPEC_NAME as RFQ_SPEC } from "./rfq/generate.mjs";
import { loadShared } from "./tsModule.mjs";
import { handleDevelopmentTechPack } from "./techpack/routes.mjs";
import { clientIp, closeAfterResponse, HttpError, readJsonBody, send } from "./http.mjs";
import { logUploadDiag } from "./uploadDiag.mjs";
import { sendFile } from "./staticFiles.mjs";
import { createSeoRouter } from "./seoRoutes.mjs";
import { handleGroups } from "./groupRoutes.mjs";
import { afterOrderPlaced, checkoutApprovals, handleProductionTechPack } from "./productionTechpack/routes.mjs";
import {
  approveDeposit, cashierLookup, cashierLookupByReference, cashPaymentOf, checkPayment, cleanupFailed, confirmCashDeposit, initialPayment, METHOD,
  paymentOverview, receiptFile, receiptsOf, recordBalancePayment, recordPayment, rejectDeposit, resubmitReceipt, transactionsOf, withPayment,
} from "./payments.mjs";
import { handleAdminSupport, handleSupport } from "./support.mjs";
import { browserKey, ownsOrder } from "./ownership.mjs";
import { parsePhoneNumberFromString } from "libphonenumber-js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** RFQ Tech Packs: <DATA_DIR>/techpacks/<designId>/RFQ-NN/ (server/rfq/generate.mjs). */
const TECHPACKS = join(DATA_DIR, "techpacks");

/** The latest RFQ of each order line: { line, designId, revision, generatedAt, warnings } or null. */
function rfqSummary(order) {
  return order.items.map((item, i) => {
    const designId = designIdOf(item);
    const latest = latestRfq(TECHPACKS, designId);
    if (!latest) return { line: i + 1, designId, revision: null };
    let generatedAt = null, warnings = null;
    try {
      const spec = JSON.parse(readFileSync(join(latest.dir, RFQ_SPEC), "utf8"));
      generatedAt = spec.meta.createdAt;
      warnings = spec.validation?.warnings?.length ?? null;
    } catch {
      // The PDF exists; its spec is unreadable: show the revision only.
    }
    return { line: i + 1, designId, revision: latest.revision, generatedAt, warnings };
  });
}
const DIST = join(ROOT, "dist");
const seoRouter = createSeoRouter(DIST);
/** "?a=1" of a raw request URL, or "" (kept on canonical redirects: UTM links stay intact). */
const rawQuery = (url = "") => {
  const i = url.indexOf("?");
  return i === -1 ? "" : url.slice(i);
};
const PORT = Number(process.env.PORT ?? 8787);
/** HOST=127.0.0.1 in production: only the local reverse proxy can reach Node. Unset: every interface (development). */
const HOST = process.env.HOST?.trim() || undefined;
const ADMIN_KEY = process.env.ADMIN_KEY ?? "";

// ---------------------------------------------------------------------------
// Admin access: the key (from the environment) is exchanged once for a
// session — a random token in an HttpOnly, SameSite=Strict cookie that
// scripts can't read and other sites can't send. Wrong keys are slowed
// down; sessions last 12 hours (and end when the server restarts).

const digest = (s) => createHash("sha256").update(s).digest();
const failures = new Map();
const sessions = new Map(); // token -> expiry (ms)
const SESSION_MS = 12 * 60 * 60 * 1000;
const COOKIE = "jk_admin";

const cookieOf = (req) =>
  Object.fromEntries((req.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")).filter((p) => p.length === 2))[COOKIE];

function sessionCookie(req, token, maxAge) {
  const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${maxAge}${secure}`;
}

function checkConfigured() {
  if (ADMIN_KEY.length < 16) throw new HttpError(503, "Admin is not configured (set ADMIN_KEY, 16+ characters, e.g. in .env.local).");
}

function login(req, key) {
  checkConfigured();
  const ip = clientIp(req);
  const now = Date.now();
  const recent = (failures.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) throw new HttpError(429, "Too many attempts. Try again in a minute.");
  if (typeof key !== "string" || !timingSafeEqual(digest(key), digest(ADMIN_KEY))) {
    failures.set(ip, [...recent, now]);
    throw new HttpError(401, "Wrong access key.");
  }
  const token = randomBytes(32).toString("hex");
  sessions.set(token, now + SESSION_MS);
  return token;
}

function requireAdmin(req) {
  checkConfigured();
  const token = cookieOf(req);
  const expiry = token ? sessions.get(token) : undefined;
  if (!expiry || expiry < Date.now()) {
    if (token) sessions.delete(token);
    throw new HttpError(401, "Please sign in.");
  }
  // State-changing requests must come from the admin page itself.
  if (req.method !== "GET" && req.headers["x-jacketek-admin"] !== "1") throw new HttpError(403, "Forbidden.");
}

/** Who did an admin action: the name typed in the admin (optional) + which session. */
const adminActor = (req, name) => {
  const who = typeof name === "string" ? name.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 60) : "";
  return `${who || "admin"} (session ${createHash("sha256").update(cookieOf(req) ?? "").digest("hex").slice(0, 8)})`;
};

/**
 * The LEGACY production-drawing size chart (production-drawing/data/official_size_chart.json,
 * 2026-10-02). It conflicts with the Master Garment Spec v0.1, which is the measurement source
 * for RFQs; shown in the admin only, labelled as legacy.
 */
function measurementsFor(size) {
  const chart = JSON.parse(readFileSync(join(ROOT, "production-drawing/data/official_size_chart.json"), "utf8").replace(/^﻿/, ""));
  const chartSize = size === "XXL" ? "2XL" : size;
  const row = chart.rows.find((r) => r.size === chartSize);
  return row
    ? { size: row.size, chestWidthFlat: row.chest_width_flat, jacketLength: row.jacket_length, sleeveLength: row.sleeve_length, source: "Legacy production-drawing chart (2026-10-02) — conflicts with the Master Garment Spec v0.1; not used for RFQs" }
    : null;
}

// ---------------------------------------------------------------------------
// Orders

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * A phone number as checkout sends it, in E.164 — Iraqi numbers may be typed
 * locally (07xx…), others need their +country code; null if not a valid number.
 */
function phoneE164(raw) {
  const v = text(raw, 40);
  if (!v) return null;
  const parsed = parsePhoneNumberFromString(v, "IQ");
  return parsed?.isValid() ? parsed.number : null;
}

/**
 * Checks an order from checkout and rebuilds it on the server: the server
 * sets the ID, date, status, product and EVERY amount (jackets + paid
 * embroidery zones + delivery = total; 50 % deposit; remaining) from the
 * shared pricing rules — client-sent prices are ignored. The customer's
 * details are checked (two phone numbers); each jacket's customisation is
 * stored as sent, with retired colours / finishes brought to today's options.
 */
async function acceptOrder(body) {
  const { PRICING, PRODUCT, MAX_QUANTITY, normalizeChoices, priceJacket, paletteFor, FIXED_MATERIALS, BUTTON_FINISHES, SIZES, orderAmounts } = await loadShared();
  const errors = [];
  const fullName = text(body?.customer?.fullName, 120);
  const phone = phoneE164(body?.customer?.phone);
  const phoneAlt = phoneE164(body?.customer?.phoneAlt);
  const city = text(body?.delivery?.city, 120);
  const area = text(body?.delivery?.area, 120);
  const address = text(body?.delivery?.address, 500);
  const notes = text(body?.delivery?.notes, 1000);

  if (fullName.length < 2) errors.push("Full name is required.");
  if (!phone) errors.push("A valid primary phone number is required.");
  if (!phoneAlt) errors.push("A valid alternative phone number is required.");
  else if (phone && phone === phoneAlt) errors.push("The alternative number must be different from the primary number.");
  if (!city) errors.push("City is required.");
  if (!area) errors.push("Area is required.");
  if (address.length < 5) errors.push("Full address is required.");

  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0 || items.length > 20) errors.push("The order must contain 1–20 jackets.");
  items.forEach((item, i) => {
    const c = item?.customization;
    if (!c || typeof c !== "object" || !c.colours || !c.materials) errors.push(`Jacket ${i + 1}: its design is missing.`);
    else if (!c.size) errors.push(`Jacket ${i + 1}: no size selected.`);
    // graded size set S / M / L / XL only — every size has its own production pattern (legacy XS / XXL have none)
    else if (!SIZES.includes(c.size)) errors.push(`Jacket ${i + 1}: size ${String(c.size).slice(0, 8)} is not available — choose S, M, L or XL.`);
    else {
      // Today's options only (a retired colour / finish is first brought to its replacement).
      const n = normalizeChoices(c);
      const colourOk = ["body", "sleeves", "trim"].every((z) => paletteFor(z === "trim" ? "rib" : FIXED_MATERIALS[z]).some((o) => o.id === n.colours[z]));
      if (!colourOk) errors.push(`Jacket ${i + 1}: a colour isn't available.`);
      if (!BUTTON_FINISHES.some((b) => b.id === n.buttons)) errors.push(`Jacket ${i + 1}: that snap finish isn't available.`);
    }
    if (!Number.isInteger(item?.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY)
      errors.push(`Jacket ${i + 1}: invalid quantity.`);
  });
  if (errors.length) throw new HttpError(400, errors.join(" "), { errors });

  // Prices come from the shared pricing rules only — never from the client.
  // An individual order is always on the individual base; the group base
  // applies through a group order (server/groups.mjs) once it has 8+ jackets.
  const lines = items.map((item) => {
    const customization = normalizeChoices(item.customization);
    const price = priceJacket(customization, "individual");
    return {
      productId: PRODUCT.id,
      productName: PRODUCT.name,
      size: customization.size,
      quantity: item.quantity,
      unitPrice: price.unitPrice,
      lineTotal: price.unitPrice * item.quantity,
      priceBreakdown: { basis: price.basis, base: price.base, surcharges: price.surcharges },
      customization,
    };
  });
  const amounts = orderAmounts(lines.reduce((s, l) => s + l.lineTotal, 0));
  return {
    createdAt: new Date().toISOString(),
    status: "pending",
    items: lines,
    pricing: { currency: PRICING.currency, ...amounts },
    customer: { fullName, phone, phoneAlt },
    delivery: { city, area, address, notes },
  };
}

/** A row of the admin list (with a short summary of each jacket's design). */
const summary = (o, summariseDesign) => ({
  id: o.id,
  createdAt: o.createdAt,
  customerName: o.customer?.fullName,
  phone: o.customer?.phone,
  phoneAlt: o.customer?.phoneAlt ?? null,
  total: o.pricing?.total ?? null,
  paymentStatus: o.payment?.status ?? null,
  product: o.items?.map((i) => i.productName).join(", "),
  size: o.items?.map((i) => i.size).join(", "),
  quantity: o.items?.reduce((n, i) => n + (i.quantity ?? 0), 0),
  design: o.items?.map((i) =>
    summariseDesign(i.customization)
      .filter((r) => r.label !== "Size")
      .map((r) => `${r.label}: ${r.value}`)
      .join(" · ")
  ),
  paymentMethod: o.payment?.method,
  status: o.status,
  productionPdf: Boolean(getProduction(o.id)),
});

/**
 * Auto-digitizes the order's uploaded images that have no stored design yet
 * (or one from an older engine) and stores them. Orders placed before
 * digitizing existed get theirs the first time they're needed.
 */
/**
 * An order as its customer sees it: their details, prices and payment —
 * with the payment QR of a cash order and the history of transfer
 * screenshots (status only, no images) — but no uploaded artwork or
 * production data. Admin-only fields (who reviewed) are left out.
 */
function customerView(order, { withDesigns = false } = {}) {
  const { reviewedBy: _reviewedBy, depositConfirmedBy: _confirmedBy, ...payment } = order.payment ?? {};
  return {
    id: order.id,
    createdAt: order.createdAt,
    status: order.status,
    customer: order.customer,
    delivery: order.delivery,
    pricing: order.pricing,
    // Just after checkout the customer's own designs come back as sent; later reads leave the artwork out.
    items: withDesigns ? order.items : order.items.map((i) => ({ ...i, customization: { ...i.customization, embroidery: [] } })),
    payment: {
      ...payment,
      cash: payment.method === METHOD.CASH ? cashPaymentOf(order.id) : null,
      receipts: payment.method === METHOD.QI ? receiptsOf(order.id).map(({ id, uploadedAt, status, rejectionReason }) => ({ id, uploadedAt, status, rejectionReason })) : [],
    },
  };
}

async function ensureDesigns(order) {
  const stored = listDesigns(order.id);
  // A stored design is reused only at the size production now asks for.
  const sameSize = (s, job) => Math.abs(s.metadata.designWidthMm - job.widthMm) < 0.05 && Math.abs(s.metadata.designHeightMm - job.heightMm) < 0.05;
  const fresh = await digitizeOrder(order, {
    skip: (job, engine) => stored.some((s) => s.line === job.line && s.elementId === job.elementId && s.designId === job.designId && s.engine === engine && s.hasStitches && sameSize(s, job)),
  });
  for (const d of fresh) saveDesign(order.id, d);
  if (fresh.length) console.log(`digitized ${fresh.length} embroidery design${fresh.length > 1 ? "s" : ""} for ${order.id}`);
  return listDesigns(order.id);
}

/** Generates (or regenerates) every line's drawing; replaces the old files. */
async function generateForOrder(order) {
  const dir = productionDir(order.id);
  const staging = `${dir}.new`;
  rmSync(staging, { recursive: true, force: true });
  const designs = (await ensureDesigns(order)).map((d) => getDesign(order.id, d.designId));
  try {
    const files = [];
    for (let line = 0; line < order.items.length; line++) {
      const r = await generateProductionPdf(order, { lineIndex: line, outDir: staging, designs });
      files.push({ line, productionId: r.productionId, pdfName: r.pdfName, artwork: r.artworkFiles.map((f) => basename(f)), gaps: r.gaps });
    }
    rmSync(dir, { recursive: true, force: true });
    renameSync(staging, dir);
    const record = { generatedAt: new Date().toISOString(), files };
    saveProduction(order.id, record);
    return record;
  } catch (err) {
    rmSync(staging, { recursive: true, force: true });
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Static site (production build)

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".glb": "model/gltf-binary", ".json": "application/json",
  ".woff2": "font/woff2", ".ttf": "font/ttf", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".mp4": "video/mp4",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".avif": "image/avif",
};

/** Files whose name carries a content hash never change: hashed build files (dist/assets/) and hashed model files (name.web-<hash>.glb). */
const IMMUTABLE = (file) => file.includes(`${sep}assets${sep}`) || /\.web-[0-9a-f]{8,}\.glb$/.test(file);

function serveStatic(req, res, path) {
  // The embroidery library is not part of dist/: it is served from its own
  // folder (runtime-assets/embroidery-library or EMBROIDERY_LIBRARY_DIR),
  // colour layers overlay first — see embroideryLibrary.mjs. Only files
  // inside those folders are reachable; anything else under the prefix is 404.
  if (path.startsWith(`${LIBRARY_URL}/`)) {
    const file = servableLibraryFile(path);
    if (!file) return send(res, 404, { error: "Not found." });
    return sendFile(req, res, file, {
      "Content-Type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      // Library files are data (images / JSON), never pages: no scripts even if opened directly.
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    });
  }
  if (!existsSync(DIST)) return send(res, 404, { error: "Not found. (Run `npm run build` to serve the site from here.)" });
  // Pages (seoRoutes.mjs): prerendered public pages, the noindex app shell for private routes,
  // canonical redirects and real 404s. Files with an extension are served as files below.
  const hasExtension = /\.[a-z0-9]{1,12}$/i.test(path) && !path.endsWith(".html");
  // Build internals (the route manifest, the prerendered page files) are never served by URL.
  if (path === "/seo-routes.json" || path.startsWith("/_pages/")) return send(res, 404, { error: "Not found." });
  if (!hasExtension) {
    const page = seoRouter.resolve(path);
    if (page?.redirect) {
      const query = rawQuery(req.url);
      res.writeHead(301, { Location: `${page.redirect}${query}`, "Cache-Control": "public, max-age=3600" });
      return res.end();
    }
    if (page?.file) {
      return sendFile(
        req,
        res,
        page.file,
        {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
          "X-Content-Type-Options": "nosniff",
          ...(page.robots ? { "X-Robots-Tag": page.robots } : {}),
          // The cashier page's address holds the payment token: never sent on as a referrer.
          ...(path.startsWith("/cash-payment") ? { "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } : {}),
        },
        page.status
      );
    }
  }
  let file = resolve(DIST, `.${decodeURIComponent(path)}`);
  if (!file.startsWith(DIST + sep) && file !== DIST) return send(res, 403, { error: "Forbidden" });
  if (!existsSync(file) || statSync(file).isDirectory()) {
    // A missing file (a path with an extension: an old hashed asset, a typo) is a 404, never the
    // site page — a CDN or a loader must not take HTML for a script or a model.
    if (hasExtension) return send(res, 404, { error: "Not found." });
    file = join(DIST, "index.html"); // client-side routes (only without a route manifest)
  }
  // Hashed files (dist/assets/, hashed jacket models) never change: cached for a year. Everything else
  // (index.html, fonts, images) is revalidated on each visit — a 304 without a body while unchanged
  // (staticFiles.mjs), so a replaced file is never served stale.
  sendFile(req, res, file, {
    "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
    "Cache-Control": IMMUTABLE(file) ? "public, max-age=31536000, immutable" : "no-cache",
    "X-Content-Type-Options": "nosniff",
    // The cashier page's address holds the payment token: never sent on as a referrer.
    ...(path.startsWith("/cash-payment") ? { "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } : {}),
  });
}

// ---------------------------------------------------------------------------
// Routes

async function handle(req, res) {
  // Before URL parsing resolves "..": a library path that tries to leave the
  // library is refused, never answered with the site page.
  if (isLibraryTraversal(req.url)) return send(res, 404, { error: "Not found." });
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  const parts = path.split("/").filter(Boolean);

  if (!path.startsWith("/api/")) {
    if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "Method not allowed.");
    return serveStatic(req, res, path);
  }

  // Uptime monitoring: the process answers and the database can be read. Nothing private.
  if (path === "/api/health" && (req.method === "GET" || req.method === "HEAD")) {
    db.prepare("SELECT 1").get();
    return send(res, 200, { ok: true });
  }

  // TEMPORARY: embroidery upload stage timings (server/uploadDiag.mjs). Tiny bodies only.
  if (path === "/api/diag/upload" && req.method === "POST") {
    logUploadDiag(await readJsonBody(req, 8 * 1024), req);
    return send(res, 200, { ok: true });
  }

  if (path === "/api/orders" && req.method === "POST") {
    const body = await readJsonBody(req);
    // Explicit final-design approvals (optional; checked before anything is stored).
    const approvals = checkoutApprovals(body, HttpError);
    const accepted = await acceptOrder(body);
    // The deposit: checked before anything is stored; a cash code is redeemed
    // (and a receipt saved) in the SAME transaction as the order — if the code
    // can't be used, no order exists.
    const plan = checkPayment(body, clientIp(req), await loadShared());
    accepted.payment = initialPayment(plan, accepted.pricing, accepted.createdAt);
    const userId = currentUser(req)?.id ?? null;
    // The browser placing the order becomes its owner (with the account, if signed in).
    const owner = browserKey(req, true);
    let order;
    try {
      order = createOrder(accepted, (o) => recordPayment(o, plan, { userId, ownerKey: owner.key }));
    } catch (err) {
      cleanupFailed(plan);
      throw err;
    }
    order = customerView(withPayment(order), { withDesigns: true });
    console.log(`order ${order.id} placed (${order.items.length} line${order.items.length > 1 ? "s" : ""})`);
    // Approved lines: Jacket ID + frozen snapshot recorded; Production Tech Pack generated in the background.
    afterOrderPlaced(order, approvals);
    // Digitize uploaded artwork in the background (never delays or fails checkout;
    // anything missed is digitized when the order is next opened).
    ensureDesigns(getOrder(order.id)).catch((err) => console.error(`digitizing ${order.id} failed:`, err));
    return send(res, 201, { order }, owner.cookie ? { "Set-Cookie": owner.cookie } : {});
  }

  // The order's owner: its current status; a new transfer screenshot after a rejection.
  // Anyone else gets the same "not found" as for an order that doesn't exist.
  if (parts[0] === "api" && parts[1] === "orders" && parts.length >= 3) {
    const id = parts[2];
    if (!ORDER_ID.test(id) || !ownsOrder(req, id)) throw new HttpError(404, "Order not found.");
    if (parts.length === 3 && req.method === "GET") return send(res, 200, { order: customerView(withPayment(getOrder(id))) }, { "Cache-Control": "no-store" });
    if (parts.length === 5 && parts[3] === "payment" && parts[4] === "receipt" && req.method === "POST") {
      checkSameSite(req);
      const body = await readJsonBody(req);
      const receipt = resubmitReceipt(id, body?.receipt, { userId: currentUser(req)?.id ?? null, shared: await loadShared() });
      console.log(`order ${id}: new transfer screenshot ${receipt.id}`);
      return send(res, 201, { order: customerView(withPayment(getOrder(id))) });
    }
    throw new HttpError(404, "Not found.");
  }

  // The payment point's cashier (no account: the QR token is the key, the PIN confirms).
  // Responses are never cached; the PIN is never logged.
  if (parts[0] === "api" && parts[1] === "cash-payment") {
    const ip = clientIp(req);
    const noStore = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
    if (parts[2] === "verify" && parts.length === 4 && req.method === "GET") return send(res, 200, { payment: cashierLookup(parts[3], ip) }, noStore);
    if (parts[2] === "reference" && parts.length === 4 && req.method === "GET") return send(res, 200, { payment: cashierLookupByReference(decodeURIComponent(parts[3]), ip) }, noStore);
    if (parts[2] === "verify" && parts.length === 5 && parts[4] === "confirm" && req.method === "POST") {
      checkSameSite(req);
      const result = confirmCashDeposit(parts[3], await readJsonBody(req, 2 * 1024), ip);
      if (!result.already) console.log(`cash deposit confirmed on ${result.orderId} at ${result.paymentPoint.name}`);
      return send(res, 200, { payment: result }, noStore);
    }
    throw new HttpError(404, "Not found.");
  }

  if (parts[0] === "api" && parts[1] === "groups") return handleGroups(req, res, url, parts);
  if (parts[0] === "api" && parts[1] === "support") return handleSupport(req, res, path);

  if (parts[0] === "api" && parts[1] === "auth") {
    if (path === "/api/auth/session" && req.method === "GET") return send(res, 200, { user: publicUser(currentUser(req)) });
    if (req.method !== "POST") throw new HttpError(405, "Method not allowed.");
    checkSameSite(req);
    if (path === "/api/auth/signup") {
      const { user, cookie } = await signUp(req, await readJsonBody(req, 16 * 1024));
      return send(res, 201, { user }, { "Set-Cookie": cookie });
    }
    if (path === "/api/auth/login") {
      const { user, cookie } = await logIn(req, await readJsonBody(req, 16 * 1024));
      return send(res, 200, { user }, { "Set-Cookie": cookie });
    }
    if (path === "/api/auth/logout") return send(res, 200, { ok: true }, { "Set-Cookie": logOut(req).cookie });
    throw new HttpError(404, "Not found.");
  }

  if (path === "/api/admin/login" && req.method === "POST") {
    const { key } = await readJsonBody(req);
    const token = login(req, key);
    return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, token, SESSION_MS / 1000) });
  }

  if (parts[0] === "api" && parts[1] === "admin") {
    requireAdmin(req);
    if (path === "/api/admin/session" && req.method === "GET") return send(res, 200, { ok: true });
    if (path === "/api/admin/logout" && req.method === "POST") {
      sessions.delete(cookieOf(req));
      return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, "", 0) });
    }
    // Development tech packs from the live configurator (engineering only, kept apart from order documents):
    // <DATA_DIR>/development-techpacks/<designId>/DEV-NN/.
    if (await handleDevelopmentTechPack(req, res, { parts, url, outRoot: join(DATA_DIR, "development-techpacks"), readJsonBody, send, HttpError })) return;
    if (parts[2] === "support") return handleAdminSupport(req, res, parts);
    if (parts[2] === "payments" && parts.length === 3 && req.method === "GET") return send(res, 200, { payments: paymentOverview() });
    const id = parts[3];
    if (parts[2] !== "orders") throw new HttpError(404, "Not found.");
    if (!id && req.method === "GET") {
      const { summariseDesign } = await loadShared();
      return send(res, 200, { orders: listOrders().map((o) => summary(withPayment(o), summariseDesign)) });
    }
    if (!id || !ORDER_ID.test(id)) throw new HttpError(404, "Order not found.");
    const order = withPayment(getOrder(id));
    if (!order) throw new HttpError(404, "Order not found.");

    if (parts.length === 4 && req.method === "GET") {
      let embroidery, embroideryError = null;
      try {
        embroidery = await ensureDesigns(order);
      } catch (err) {
        console.error(`digitizing ${id} failed:`, err);
        embroidery = listDesigns(id);
        embroideryError = "Auto-digitizing failed for this order.";
      }
      return send(res, 200, {
        order,
        measurements: order.items.map((i) => measurementsFor(i.size)),
        production: getProduction(id),
        rfq: rfqSummary(order),
        embroidery,
        embroideryError,
        transactions: transactionsOf(id),
        receipts: receiptsOf(id),
        cashPayment: cashPaymentOf(id),
      });
    }

    // Deposits: the ledger, admin review of transfers, the balance on delivery.
    if (parts[4] === "payment") {
      if (parts.length === 5 && req.method === "GET") return send(res, 200, { payment: order.payment, transactions: transactionsOf(id), receipts: receiptsOf(id) });
      if (parts.length === 6 && req.method === "POST") {
        const body = await readJsonBody(req, 4 * 1024);
        const by = adminActor(req, body?.by);
        if (parts[5] === "approve") approveDeposit(id, by);
        else if (parts[5] === "reject") rejectDeposit(id, by, typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "");
        else if (parts[5] === "balance") {
          const method = Object.values(METHOD).includes(body?.method) ? body.method : METHOD.CASH_ON_DELIVERY;
          recordBalancePayment(id, by, method, typeof body?.reference === "string" ? body.reference.trim().slice(0, 120) : "");
        } else throw new HttpError(404, "Not found.");
        console.log(`payment ${parts[5]} on ${id} by ${by}`);
        const fresh = withPayment(getOrder(id));
        return send(res, 200, { payment: fresh.payment, transactions: transactionsOf(id), receipts: receiptsOf(id) });
      }
    }

    // A transfer screenshot: admin only, never cached, never rendered as a page.
    if (parts[4] === "receipts" && parts.length === 6 && req.method === "GET") {
      const r = receiptFile(id, parts[5]);
      if (!r) throw new HttpError(404, "Receipt not found.");
      res.writeHead(200, {
        "Content-Type": r.type,
        "Content-Length": statSync(r.file).size,
        "Content-Disposition": `${url.searchParams.get("download") === "1" ? "attachment" : "inline"}; filename="${id}-${r.name}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      });
      return createReadStream(r.file).pipe(res);
    }

    // Digitized design files: preview.svg, design.dst, metadata.json
    if (parts[4] === "embroidery" && parts.length === 7 && req.method === "GET") {
      const d = getDesign(id, parts[5]);
      if (!d) throw new HttpError(404, "Design not found.");
      const file = parts[6];
      const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
      if (file === "preview.svg") {
        res.writeHead(200, { ...headers, "Content-Type": "image/svg+xml", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" });
        return res.end(d.previewSvg);
      }
      if (file === "design.dst") {
        res.writeHead(200, { ...headers, "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${d.designId}.dst"`, "Content-Length": d.dst.length });
        return res.end(d.dst);
      }
      if (file === "metadata.json") return send(res, 200, d.metadata, { "Content-Disposition": `attachment; filename="${d.designId}.json"` });
      throw new HttpError(404, "Not found.");
    }

    if (parts[4] === "production-pdf" && parts.length === 5 && req.method === "POST") {
      try {
        const production = await generateForOrder(order);
        console.log(`production PDF generated for ${id}`);
        return send(res, 200, { production });
      } catch (err) {
        if (err instanceof MissingOrderDataError) throw new HttpError(422, err.message, { missing: err.missing });
        throw err;
      }
    }

    // Customer Production Tech Pack (active master + approved snapshot): server/productionTechpack/routes.mjs.
    if (await handleProductionTechPack(req, res, { order, parts, url, readJsonBody, send, HttpError })) return;

    // RFQ Tech Pack: generated from the STORED order (never from request data).
    if (parts[4] === "rfq" && parts.length === 5 && req.method === "POST") {
      const body = await readJsonBody(req, 1024);
      const line = Number(body?.line ?? 1);
      if (!Number.isInteger(line) || line < 1 || line > order.items.length) throw new HttpError(400, "Invalid order line.");
      try {
        const r = await generateRFQTechPack(order, { lineIndex: line - 1, outRoot: TECHPACKS });
        console.log(`RFQ ${r.designId} ${r.revision} generated for ${id} line ${line}`);
        const v = r.validation;
        return send(res, 200, { line, designId: r.designId, revision: r.revision, pages: r.pages, errors: v.errors.length, warnings: v.warnings.map((w) => w.message), info: v.info.length, rfq: rfqSummary(order) });
      } catch (err) {
        if (err instanceof RfqError) throw new HttpError(err.status, err.message, { issues: err.issues });
        throw err;
      }
    }
    if (parts[4] === "rfq" && parts.length === 7 && parts[6] === "latest.pdf" && req.method === "GET") {
      const line = Number(parts[5]);
      if (!Number.isInteger(line) || line < 1 || line > order.items.length) throw new HttpError(404, "Order line not found.");
      const designId = designIdOf(order.items[line - 1]);
      const latest = latestRfq(TECHPACKS, designId);
      if (!latest) throw new HttpError(404, "No RFQ generated yet.");
      const file = join(latest.dir, RFQ_PDF);
      const name = `JACKETEK-RFQ-${designId}-${latest.revision}.pdf`;
      res.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${url.searchParams.get("inline") === "1" ? "inline" : "attachment"}; filename="${name}"`,
        "Content-Length": statSync(file).size,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      return createReadStream(file).pipe(res);
    }

    if (parts[4] === "production-pdf" && parts.length === 6 && req.method === "GET") {
      const production = getProduction(id);
      const name = parts[5];
      if (!production?.files.some((f) => f.pdfName === name)) throw new HttpError(404, "PDF not generated yet.");
      const file = join(productionDir(id), name);
      if (!existsSync(file)) throw new HttpError(404, "PDF not found. Generate it again.");
      res.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${url.searchParams.get("inline") === "1" ? "inline" : "attachment"}; filename="${name}"`,
        "Content-Length": statSync(file).size,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      return createReadStream(file).pipe(res);
    }
  }
  throw new HttpError(404, "Not found.");
}

createServer((req, res) => {
  handle(req, res).catch((err) => {
    const status = err instanceof HttpError || err instanceof AuthError ? err.status : 500;
    if (status === 500) console.error(err);
    const extra = err instanceof AuthError ? (err.fields ? { fields: err.fields } : {}) : (err.extra ?? {});
    if (!res.headersSent) send(res, status, { error: status === 500 ? "Something went wrong." : err.message, ...extra }, closeAfterResponse(req, res));
    else res.end();
  });
}).listen(PORT, HOST, () => {
  console.log(`JACKETEK server on http://${HOST ?? "localhost"}:${PORT} — database ${DB_PATH}`);
  if (ADMIN_KEY.length < 16) console.warn("ADMIN_KEY is not set (16+ characters, e.g. in .env.local): admin sign-in is disabled.");
});
