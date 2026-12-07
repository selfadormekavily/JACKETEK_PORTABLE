// Deposit payments, the payment ledger, cash payment QR tokens and transfer
// receipts (schema: server/migrations.mjs v4 + v5).
//
//   cash_payment_tokens   one per cash order: the payment QR's token and the
//                         short fallback reference (PAY-XXXXXX), stored only as
//                         SHA-256 hashes. Both are derived from the order id, a
//                         random salt and the server's payment secret, so the
//                         server can show them again to the order's owner and
//                         the admin — a copied database alone reveals neither.
//   payment_receipts      every Qi Card transfer screenshot with its own review
//                         status (a rejected one stays; the customer uploads a
//                         new one); the image in <DATA_DIR>/payment-receipts/<orderId>/,
//                         never public, admin only
//   payment_transactions  THE ledger: every deposit / balance payment / refund
//   orders.*              the order's payment summary, recomputed from the
//                         ledger whenever it changes (refreshOrderPayment)
//   payment_codes         the retired printed cash codes (v4): history only
//
// Rules: the server computes every amount (orderAmounts, shared with the
// website). A cash deposit is confirmed only by the payment point's cashier
// — the QR page plus the point's PIN, which lives in the server environment
// (BOOK_CENTER_CASHIER_PIN) and nowhere else — for exactly the deposit the
// server stored. A transfer is never "paid" until an admin approves it.
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import "./migrations.mjs";
import { HttpError } from "./http.mjs";
import { DATA_DIR, db } from "./orders.mjs";

export const METHOD = { CASH: "CASH_PAYMENT_POINT", QI: "QI_CARD_TRANSFER", CASH_ON_DELIVERY: "CASH_ON_DELIVERY" };
export const STATUS = {
  UNPAID: "UNPAID",
  DEPOSIT_PENDING: "DEPOSIT_PENDING",
  DEPOSIT_PAID: "DEPOSIT_PAID",
  FULLY_PAID: "FULLY_PAID",
  REJECTED: "PAYMENT_REJECTED",
};

/**
 * Where cash deposits are paid. `pinEnv` names the server setting holding
 * the point's cashier PIN (never sent to a browser, never stored in Git).
 */
export const PAYMENT_POINTS = {
  BOOK_CENTER_HAY_AL_JAMIAA: {
    id: "BOOK_CENTER_HAY_AL_JAMIAA",
    name: "Book Center",
    address: "بغداد — حي الجامعة — شارع الربيع — قرب نفق الصحافة",
    pinEnv: "BOOK_CENTER_CASHIER_PIN",
  },
};
export const CASH_POINT = PAYMENT_POINTS.BOOK_CENTER_HAY_AL_JAMIAA;
/** Kept for orders' `payment_location` column (shown to the admin). */
export const PAYMENT_LOCATION = CASH_POINT.name;

const RECEIPTS = join(DATA_DIR, "payment-receipts");
const now = () => new Date().toISOString();
const sha = (s) => createHash("sha256").update(s).digest("hex");

/**
 * The server's payment secret: PAYMENT_CODE_SECRET (32+ characters) or, if
 * unset, a random key created once in <DATA_DIR>/secrets/ (outside Git and
 * the website). Payment QR tokens and references are derived with it —
 * changing or losing it makes the QR codes of unpaid cash orders stop working.
 */
function paymentSecret() {
  const env = process.env.PAYMENT_CODE_SECRET ?? "";
  if (env.length >= 32) return env;
  const dir = join(DATA_DIR, "secrets");
  const file = join(dir, "payment-code.key");
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, randomBytes(32).toString("hex"), { flag: "wx" });
    try {
      chmodSync(file, 0o600);
    } catch {
      /* Windows: the folder's own permissions apply */
    }
  }
  return readFileSync(file, "utf8").trim();
}
const SECRET = paymentSecret();

// ---------------------------------------------------------------------------
// Cash payment QR: token + short reference

const derive = (label, orderId, salt) => createHmac("sha256", SECRET).update(`jacketek-cash-${label}:${orderId}:${salt}`).digest();
// No 0/O, 1/I/L: easy to read aloud and to type.
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const REF_LENGTH = 6;

/** 256-bit, URL-safe (43 characters). */
const tokenFor = (orderId, salt) => derive("qr", orderId, salt).toString("base64url");
function referenceFor(orderId, salt) {
  const bytes = derive("ref", orderId, salt);
  let ref = "";
  for (let i = 0; i < REF_LENGTH; i++) ref += REF_ALPHABET[bytes.readUInt32BE(i * 4) % REF_ALPHABET.length];
  return `PAY-${ref}`;
}
const tokenHash = (token) => sha(`jacketek-cash-qr:${token}`);
const referenceHash = (ref) => sha(`jacketek-cash-ref:${ref}`);

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** "pay-7k3m9q" / "7K3 M9Q" / "PAY 7K3M9Q" → "PAY-7K3M9Q"; anything else → null. */
export function normaliseReference(raw) {
  if (typeof raw !== "string" || raw.length > 24) return null;
  const s = raw.toUpperCase().replace(/[\s-]/g, "").replace(/^PAY/, "");
  return s.length === REF_LENGTH && [...s].every((c) => REF_ALPHABET.includes(c)) ? `PAY-${s}` : null;
}

/** Creates the order's payment QR (inside the order's transaction). */
function createCashToken(orderId, pointId, at) {
  const insert = db.prepare(`INSERT INTO cash_payment_tokens (id, order_id, token_hash, reference_hash, salt, payment_point_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`);
  for (let attempt = 0; ; attempt++) {
    const salt = randomBytes(16).toString("hex");
    try {
      insert.run(`CT-${randomUUID()}`, orderId, tokenHash(tokenFor(orderId, salt)), referenceHash(referenceFor(orderId, salt)), salt, pointId, at);
      return;
    } catch (err) {
      // A reference already in use (1 in ~887 million per order): pick another salt.
      if (attempt >= 5 || !/UNIQUE/i.test(String(err?.message))) throw err;
    }
  }
}

const tokenRowOfOrder = db.prepare("SELECT * FROM cash_payment_tokens WHERE order_id = ?");
const tokenRowByHash = db.prepare("SELECT * FROM cash_payment_tokens WHERE token_hash = ?");
const tokenRowByRef = db.prepare("SELECT * FROM cash_payment_tokens WHERE reference_hash = ?");

/**
 * The configured public address of the website (PUBLIC_APP_URL, e.g.
 * https://jacketek.example), or null — then the browser uses its own address
 * (the current localhost / ngrok / production origin).
 */
export function publicBase() {
  const v = (process.env.PUBLIC_APP_URL ?? "").trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/**
 * The order's payment QR for its OWNER (or the admin): the verification
 * path the QR opens, the full URL when PUBLIC_APP_URL is set, and the
 * fallback reference. Null for orders without one.
 */
export function cashPaymentOf(orderId) {
  const row = tokenRowOfOrder.get(orderId);
  if (!row) return null;
  const token = tokenFor(orderId, row.salt);
  const path = `/cash-payment/verify/${token}`;
  const base = publicBase();
  return { reference: referenceFor(orderId, row.salt), path, url: base ? `${base}${path}` : null, pointId: row.payment_point_id, status: row.status };
}

// Cashier-side guards. Unknown tokens / references: 20 per client address per
// 15 minutes. Wrong PINs: 5 per QR AND 5 per address per 15 minutes, then a
// 15-minute pause (never a permanent lock).
const WINDOW = 15 * 60 * 1000;
const failures = new Map();
const recent = (key) => {
  const list = (failures.get(key) ?? []).filter((t) => Date.now() - t < WINDOW);
  failures.set(key, list);
  return list;
};
const fail = (key) => recent(key).push(Date.now());
function lookupGuard(ip) {
  if (recent(`lookup:${ip}`).length >= 20) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.", { code: "CASHIER_RATE_LIMIT" });
}
const INVALID_REFERENCE = () => new HttpError(404, "This payment reference isn't valid.", { code: "CASH_REFERENCE_INVALID" });

function rowForToken(token, ip) {
  lookupGuard(ip);
  const row = typeof token === "string" && TOKEN_PATTERN.test(token) ? tokenRowByHash.get(tokenHash(token)) : null;
  if (!row) {
    fail(`lookup:${ip}`);
    throw INVALID_REFERENCE();
  }
  return row;
}

const cashOrder = db.prepare(`SELECT id, status, customer_name, phone, total, deposit_required, deposit_received, balance_remaining,
  payment_method, payment_status, payment_point_id, deposit_confirmed_at FROM orders WHERE id = ?`);
const confirmedCashDeposit = db.prepare(`SELECT * FROM payment_transactions WHERE order_id = ? AND type = 'DEPOSIT'
  AND method = 'CASH_PAYMENT_POINT' AND status = 'CONFIRMED' ORDER BY confirmed_at DESC LIMIT 1`);

const CANCELLED = new Set(["cancelled", "canceled", "CANCELLED", "CANCELED"]);

/** PAYABLE · PAID · NOT_PAYABLE (cancelled / voided / not a cash order / no deposit). */
function stateOf(order, row) {
  if (!order) return "NOT_PAYABLE";
  if (order.payment_status === STATUS.DEPOSIT_PAID || order.payment_status === STATUS.FULLY_PAID) return "PAID";
  if (row.status !== "ACTIVE" || CANCELLED.has(order.status)) return "NOT_PAYABLE";
  if (order.payment_method !== METHOD.CASH || order.payment_point_id !== row.payment_point_id) return "NOT_PAYABLE";
  if (!(order.deposit_required > 0)) return "NOT_PAYABLE";
  return "PAYABLE";
}

function cashierView(row) {
  const order = cashOrder.get(row.order_id);
  const state = stateOf(order, row);
  const point = PAYMENT_POINTS[row.payment_point_id];
  const view = { state, orderId: order?.id ?? null, paymentPoint: { id: row.payment_point_id, name: point?.name ?? row.payment_point_id } };
  if (state === "NOT_PAYABLE") return view;
  const paid = state === "PAID" ? confirmedCashDeposit.get(order.id) : null;
  return {
    ...view,
    customerName: order.customer_name,
    phone: order.phone,
    total: order.total,
    deposit: order.deposit_required,
    remaining: order.total - order.deposit_required,
    paymentStatus: order.payment_status,
    confirmed: state === "PAID" ? { amount: paid?.amount_iqd ?? order.deposit_received, at: paid?.confirmed_at ?? order.deposit_confirmed_at } : null,
  };
}

/** The cashier's page data for a scanned QR (404 for an unknown token). */
export function cashierLookup(token, ip) {
  const row = rowForToken(token, ip);
  return { ...cashierView(row), token };
}

/** A typed reference → the same page (its token, to open the QR's page). */
export function cashierLookupByReference(raw, ip) {
  lookupGuard(ip);
  const ref = normaliseReference(raw);
  const row = ref ? tokenRowByRef.get(referenceHash(ref)) : null;
  if (!row) {
    fail(`lookup:${ip}`);
    throw INVALID_REFERENCE();
  }
  return { ...cashierView(row), token: tokenFor(row.order_id, row.salt) };
}

function pinMatches(entered, configured) {
  if (typeof entered !== "string" || !entered || entered.length > 64) return false;
  return timingSafeEqual(Buffer.from(sha(`pin:${entered.trim()}`), "hex"), Buffer.from(sha(`pin:${configured}`), "hex"));
}

/**
 * The cashier confirms the deposit: PIN checked (rate-limited), then in ONE
 * transaction the order is re-read and must still be payable; the amount is
 * the SERVER's deposit (a client-sent figure is only compared — a mismatch
 * means the page is out of date and nothing is recorded). Exactly one
 * CONFIRMED cash deposit can exist per order (also a unique index), so
 * repeating the request returns { already: true } and records nothing.
 */
export function confirmCashDeposit(token, body, ip) {
  const row = rowForToken(token, ip);
  const point = PAYMENT_POINTS[row.payment_point_id];
  if (recent(`pin:${row.id}`).length >= 5 || recent(`pin-ip:${ip}`).length >= 5)
    throw new HttpError(429, "Too many wrong PIN attempts. Try again in 15 minutes.", { code: "CASHIER_PIN_LOCKED" });
  const configured = (point && process.env[point.pinEnv]?.trim()) || "";
  if (!configured) throw new HttpError(503, "Cash confirmation isn't set up for this payment point yet.", { code: "CASHIER_PIN_UNSET" });
  if (!pinMatches(body?.pin, configured)) {
    fail(`pin:${row.id}`);
    fail(`pin-ip:${ip}`);
    throw new HttpError(403, "The confirmation PIN is incorrect.", { code: "CASHIER_PIN_WRONG" });
  }
  // The right PIN: earlier typos on this QR / this phone are forgotten.
  failures.delete(`pin:${row.id}`);
  failures.delete(`pin-ip:${ip}`);
  const via = body?.via === "reference" ? "reference" : "qr";

  const result = inTx(() => {
    const current = db.prepare("SELECT * FROM cash_payment_tokens WHERE id = ?").get(row.id);
    const order = cashOrder.get(current.order_id);
    const state = stateOf(order, current);
    if (state === "PAID") return { already: true };
    if (state !== "PAYABLE") throw new HttpError(409, "This payment can't be confirmed right now.", { code: "CASH_NOT_PAYABLE" });
    const deposit = order.deposit_required;
    if (body?.expectedDeposit !== undefined && Number(body.expectedDeposit) !== deposit)
      throw new HttpError(409, "The amount on this page is out of date. Reload the page and check the deposit again.", { code: "CASH_AMOUNT_CHANGED" });
    const at = now();
    const actor = `${point.name} cashier`;
    insertTx.run(`PT-${randomUUID()}`, order.id, "DEPOSIT", METHOD.CASH, deposit, "CONFIRMED", at, at,
      referenceFor(order.id, current.salt), `Cash deposit received at ${point.name}`, actor, point.id, `CASHIER_PIN_${via.toUpperCase()}`);
    db.prepare("UPDATE cash_payment_tokens SET status = 'USED', used_at = ? WHERE id = ? AND status = 'ACTIVE'").run(at, current.id);
    db.prepare("UPDATE orders SET deposit_confirmed_by = ? WHERE id = ?").run(actor, order.id);
    refreshOrderPayment(order.id);
    return { already: false };
  });
  return { ...result, ...cashierView(db.prepare("SELECT * FROM cash_payment_tokens WHERE id = ?").get(row.id)) };
}

// ---------------------------------------------------------------------------
// Transfer receipts

const SIGNATURES = [
  { type: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: "image/png", ext: "png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { type: "image/webp", ext: "webp", test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
];

/**
 * A transfer screenshot from checkout: { dataUrl: "data:image/png;base64,…" }.
 * Accepted only when the BYTES are a JPEG / PNG / WEBP (the declared type
 * must agree) and within the size limit. Returns { type, ext, bytes }.
 */
export function readReceipt(receipt, { types, maxBytes }) {
  const url = typeof receipt?.dataUrl === "string" ? receipt.dataUrl : "";
  const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(url.slice(0, maxBytes * 1.4 + 100));
  if (!m) throw new HttpError(400, "Upload a screenshot of your transfer.", { code: "RECEIPT_MISSING" });
  const declared = m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase();
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > maxBytes) throw new HttpError(400, `The transfer screenshot is too large (${Math.round(maxBytes / 1024 / 1024)} MB max).`, { code: "RECEIPT_TOO_LARGE" });
  const sig = SIGNATURES.find((s) => s.test(bytes));
  if (!types.includes(declared) || !sig || sig.type !== declared || bytes.length < 64)
    throw new HttpError(400, "The transfer screenshot must be a JPG, PNG or WEBP image.", { code: "RECEIPT_TYPE" });
  return { type: sig.type, ext: sig.ext, bytes };
}

export function receiptFile(orderId, receiptId) {
  const row = db.prepare("SELECT * FROM payment_receipts WHERE id = ? AND order_id = ?").get(receiptId, orderId);
  if (!row) return null;
  const file = join(RECEIPTS, orderId, row.file_name);
  return existsSync(file) ? { file, type: row.mime_type, bytes: row.bytes, name: row.file_name } : null;
}

const receiptRows = db.prepare("SELECT * FROM payment_receipts WHERE order_id = ? ORDER BY uploaded_at, id");
/** Every transfer screenshot of an order, oldest first (no image data). */
export const receiptsOf = (orderId) =>
  receiptRows.all(orderId).map((r) => ({
    id: r.id, uploadedAt: r.uploaded_at, status: r.status ?? "PENDING", amount: r.amount_iqd, mimeType: r.mime_type, bytes: r.bytes,
    reviewedAt: r.reviewed_at, reviewedBy: r.reviewed_by, rejectionReason: r.rejection_reason,
  }));

/**
 * Stores one transfer screenshot (a new file — never replacing an earlier
 * one), its PENDING ledger row, and points the order at it. Runs inside a
 * transaction; `plan.writtenFile` lets the caller delete the file if that
 * transaction rolls back.
 */
function storeReceipt(orderId, receipt, { userId, deposit, at, plan }) {
  const id = `RC-${randomUUID()}`;
  const txId = `PT-${randomUUID()}`;
  const fileName = `${id}.${receipt.ext}`;
  const dir = join(RECEIPTS, orderId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, fileName), receipt.bytes, { flag: "wx" });
  plan.writtenFile = join(dir, fileName);
  db.prepare(`INSERT INTO payment_receipts (id, order_id, user_id, method, amount_iqd, mime_type, bytes, sha256, file_name, uploaded_at, status, transaction_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`).run(id, orderId, userId, METHOD.QI, deposit, receipt.type, receipt.bytes.length, createHash("sha256").update(receipt.bytes).digest("hex"), fileName, at, txId);
  insertTx.run(txId, orderId, "DEPOSIT", METHOD.QI, deposit, "PENDING", at, null, id, "Qi Card transfer — awaiting review", "customer", null, "CUSTOMER_UPLOAD");
  db.prepare("UPDATE orders SET payment_receipt_id = ?, payment_submitted_at = ? WHERE id = ?").run(id, at, orderId);
  return { id, uploadedAt: at, mimeType: receipt.type, bytes: receipt.bytes.length };
}

// ---------------------------------------------------------------------------
// Placing an order's payment (inside createOrder's transaction)

const insertTx = db.prepare(`INSERT INTO payment_transactions
  (id, order_id, type, method, amount_iqd, status, created_at, confirmed_at, reference, notes, actor, payment_point_id, source)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

/**
 * Validates the checkout's payment choice BEFORE anything is stored.
 * Returns a plan for recordPayment: { method } (cash at the payment point:
 * nothing to check — the cashier confirms later) or { method, receipt }.
 * Anything else the client sends (a code, an amount, a status) is ignored.
 */
export function checkPayment(body, _ip, shared) {
  const method = body?.payment?.method;
  if (method === METHOD.CASH) return { method, pointId: CASH_POINT.id };
  if (method === METHOD.QI) return { method, receipt: readReceipt(body?.payment?.receipt, { types: shared.RECEIPT_TYPES, maxBytes: shared.RECEIPT_MAX_BYTES }) };
  throw new HttpError(400, "Choose a payment method.", { code: "PAYMENT_METHOD" });
}

/** The order's payment record as first stored: nothing is paid yet. */
export function initialPayment(plan, amounts, at) {
  const cash = plan.method === METHOD.CASH;
  return {
    method: plan.method,
    status: cash ? STATUS.UNPAID : STATUS.DEPOSIT_PENDING,
    location: cash ? PAYMENT_LOCATION : null,
    pointId: cash ? plan.pointId : null,
    depositRequired: amounts.deposit,
    depositReceived: 0,
    balance: amounts.total,
    submittedAt: at,
    depositConfirmedAt: null,
  };
}

/**
 * Runs inside the order's transaction: creates the cash order's payment QR,
 * or stores the transfer receipt with its PENDING ledger row; writes the
 * order's payment columns and its owner key.
 */
export function recordPayment(order, plan, { userId = null, ownerKey = null } = {}) {
  const at = order.payment.submittedAt;
  const deposit = order.pricing.deposit;
  if (plan.method === METHOD.CASH) {
    createCashToken(order.id, plan.pointId, at);
    db.prepare("UPDATE orders SET payment_location = ?, payment_point_id = ? WHERE id = ?").run(PAYMENT_LOCATION, plan.pointId, order.id);
  } else {
    order.payment.receipt = storeReceipt(order.id, plan.receipt, { userId, deposit, at, plan });
  }
  db.prepare("UPDATE orders SET phone_alt = ?, deposit_required = ?, payment_submitted_at = ?, user_id = COALESCE(user_id, ?), owner_key = ? WHERE id = ?")
    .run(order.customer.phoneAlt, deposit, at, userId, ownerKey, order.id);
  refreshOrderPayment(order.id);
  // The stored JSON matches the columns (receipt id included).
  db.prepare("UPDATE orders SET data = ? WHERE id = ?").run(JSON.stringify(order), order.id);
}

/** Removes a receipt written by a transaction that then rolled back. */
export function cleanupFailed(plan) {
  if (plan?.writtenFile) rmSync(plan.writtenFile, { force: true });
}

/**
 * The customer uploads a new transfer screenshot after the last one was
 * rejected. The rejected one (file, row, ledger entry) is kept; the new one
 * is PENDING → the order is DEPOSIT_PENDING again.
 */
export function resubmitReceipt(orderId, receiptBody, { userId, shared }) {
  const receipt = readReceipt(receiptBody, { types: shared.RECEIPT_TYPES, maxBytes: shared.RECEIPT_MAX_BYTES });
  const plan = {};
  try {
    return inTx(() => {
      const order = db.prepare("SELECT payment_method, payment_status, deposit_required FROM orders WHERE id = ?").get(orderId);
      if (!order || order.payment_method !== METHOD.QI || order.payment_status !== STATUS.REJECTED)
        throw new HttpError(409, "A new transfer screenshot can only be sent after the previous one was rejected.", { code: "RECEIPT_NOT_NEEDED" });
      const stored = storeReceipt(orderId, receipt, { userId, deposit: order.deposit_required, at: now(), plan });
      refreshOrderPayment(orderId);
      return stored;
    });
  } catch (err) {
    cleanupFailed(plan);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// The ledger → the order's payment summary

const txsOf = db.prepare("SELECT * FROM payment_transactions WHERE order_id = ? ORDER BY created_at, id");

/**
 * Recomputes an order's payment columns from its transactions:
 *   received  = confirmed deposits + balance payments − refunds
 *   balance   = total − received
 *   status    = FULLY_PAID (received ≥ total) · DEPOSIT_PAID (≥ deposit)
 *               · DEPOSIT_PENDING (a deposit awaits review)
 *               · PAYMENT_REJECTED (the latest deposit was rejected) · UNPAID
 */
export function refreshOrderPayment(orderId) {
  const order = db.prepare("SELECT total, deposit_required FROM orders WHERE id = ?").get(orderId);
  if (!order || order.deposit_required === null) return null;
  const txs = txsOf.all(orderId);
  const confirmed = (t) => t.status === "CONFIRMED";
  const received = txs.filter((t) => confirmed(t) && t.type !== "REFUND").reduce((s, t) => s + t.amount_iqd, 0) - txs.filter((t) => confirmed(t) && t.type === "REFUND").reduce((s, t) => s + t.amount_iqd, 0);
  const deposits = txs.filter((t) => t.type === "DEPOSIT");
  const status =
    received >= order.total ? STATUS.FULLY_PAID
    : received >= order.deposit_required ? STATUS.DEPOSIT_PAID
    : deposits.some((t) => t.status === "PENDING") ? STATUS.DEPOSIT_PENDING
    : deposits.at(-1)?.status === "REJECTED" ? STATUS.REJECTED
    : STATUS.UNPAID;
  const depositAt = received >= order.deposit_required ? (deposits.filter(confirmed).at(-1)?.confirmed_at ?? null) : null;
  db.prepare("UPDATE orders SET payment_status = ?, deposit_received = ?, balance_remaining = ?, deposit_confirmed_at = ? WHERE id = ?").run(status, received, order.total - received, depositAt, orderId);
  return status;
}

const paymentRow = db.prepare(`SELECT payment_method, payment_status, total, deposit_required, deposit_received, balance_remaining, payment_location,
  payment_point_id, payment_code_id, payment_receipt_id, payment_submitted_at, deposit_confirmed_at, deposit_confirmed_by, payment_reviewed_at,
  payment_reviewed_by, payment_rejection_reason, phone_alt
  FROM orders WHERE id = ?`);

/**
 * The order with its CURRENT payment state (the stored JSON is the order as
 * placed). Orders from before deposits come back untouched. Orders paid
 * with a retired printed cash code keep showing that code's record.
 */
export function withPayment(order) {
  if (!order) return order;
  const r = paymentRow.get(order.id);
  if (!r || r.deposit_required === null) return order;
  const code = r.payment_code_id ? db.prepare("SELECT id, status, redeemed_at FROM payment_codes WHERE id = ?").get(r.payment_code_id) : null;
  const latest = r.payment_receipt_id ? receiptsOf(order.id).find((x) => x.id === r.payment_receipt_id) : null;
  return {
    ...order,
    payment: {
      ...order.payment,
      method: r.payment_method,
      status: r.payment_status,
      location: r.payment_location,
      pointId: r.payment_point_id,
      depositRequired: r.deposit_required,
      depositReceived: r.deposit_received,
      balance: r.balance_remaining,
      submittedAt: r.payment_submitted_at,
      depositConfirmedAt: r.deposit_confirmed_at,
      depositConfirmedBy: r.deposit_confirmed_by,
      reviewedAt: r.payment_reviewed_at,
      reviewedBy: r.payment_reviewed_by,
      rejectionReason: r.payment_rejection_reason,
      cashCode: code ? { id: code.id, status: code.status, redeemedAt: code.redeemed_at } : null,
      receipt: latest ? { id: latest.id, uploadedAt: latest.uploadedAt, mimeType: latest.mimeType, bytes: latest.bytes, status: latest.status } : (order.payment?.receipt ?? null),
    },
  };
}

export const transactionsOf = (orderId) =>
  txsOf.all(orderId).map((t) => ({
    id: t.id, type: t.type, method: t.method, amount: t.amount_iqd, status: t.status, createdAt: t.created_at,
    confirmedAt: t.confirmed_at, reference: t.reference, notes: t.notes, actor: t.actor, paymentPointId: t.payment_point_id, source: t.source,
  }));

// ---------------------------------------------------------------------------
// Admin review

function inTx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

const pendingDeposit = (orderId) => db.prepare("SELECT * FROM payment_transactions WHERE order_id = ? AND type = 'DEPOSIT' AND status = 'PENDING' ORDER BY created_at DESC LIMIT 1").get(orderId);
const reviewReceipt = db.prepare("UPDATE payment_receipts SET status = ?, reviewed_at = ?, reviewed_by = ?, rejection_reason = ? WHERE transaction_id = ? OR (transaction_id IS NULL AND id = ?)");

/** Approves the pending transfer deposit → DEPOSIT_PAID (approvedAt / approvedBy recorded). */
export function approveDeposit(orderId, by) {
  return inTx(() => {
    const tx = pendingDeposit(orderId);
    if (!tx) throw new HttpError(409, "There is no deposit waiting for review on this order.");
    const at = now();
    db.prepare("UPDATE payment_transactions SET status = 'CONFIRMED', confirmed_at = ?, actor = ?, source = COALESCE(source, 'ADMIN_REVIEW') WHERE id = ?").run(at, by, tx.id);
    reviewReceipt.run("APPROVED", at, by, null, tx.id, tx.reference);
    db.prepare("UPDATE orders SET payment_reviewed_at = ?, payment_reviewed_by = ?, payment_rejection_reason = NULL, deposit_confirmed_by = ? WHERE id = ?").run(at, by, by, orderId);
    return refreshOrderPayment(orderId);
  });
}

/** Rejects the pending transfer deposit → PAYMENT_REJECTED (with an optional reason); the customer may upload a new one. */
export function rejectDeposit(orderId, by, reason) {
  return inTx(() => {
    const tx = pendingDeposit(orderId);
    if (!tx) throw new HttpError(409, "There is no deposit waiting for review on this order.");
    const at = now();
    db.prepare("UPDATE payment_transactions SET status = 'REJECTED', actor = ?, notes = ? WHERE id = ?").run(by, reason || tx.notes, tx.id);
    reviewReceipt.run("REJECTED", at, by, reason || null, tx.id, tx.reference);
    db.prepare("UPDATE orders SET payment_reviewed_at = ?, payment_reviewed_by = ?, payment_rejection_reason = ? WHERE id = ?").run(at, by, reason || null, orderId);
    return refreshOrderPayment(orderId);
  });
}

/** Records the remaining balance as received (e.g. cash on delivery) → FULLY_PAID. */
export function recordBalancePayment(orderId, by, method, reference) {
  return inTx(() => {
    const row = db.prepare("SELECT balance_remaining, payment_status FROM orders WHERE id = ?").get(orderId);
    if (!row || row.balance_remaining === null) throw new HttpError(409, "This order has no deposit record.");
    if (row.payment_status !== STATUS.DEPOSIT_PAID) throw new HttpError(409, "The deposit must be confirmed before the balance is recorded.");
    if (row.balance_remaining <= 0) throw new HttpError(409, "Nothing is left to pay on this order.");
    const at = now();
    insertTx.run(`PT-${randomUUID()}`, orderId, "BALANCE_PAYMENT", method, row.balance_remaining, "CONFIRMED", at, at, reference || null, "Balance received", by, null, "ADMIN_RECORDED");
    return refreshOrderPayment(orderId);
  });
}

/** Every order on the deposit model, newest first, for the admin's Payments view. */
export function paymentOverview() {
  const lastConfirmedDeposit = db.prepare("SELECT id FROM payment_transactions WHERE order_id = ? AND type = 'DEPOSIT' AND status = 'CONFIRMED' ORDER BY confirmed_at DESC LIMIT 1");
  const receiptCounts = db.prepare("SELECT COUNT(*) AS n, SUM(status = 'REJECTED') AS rejected FROM payment_receipts WHERE order_id = ?");
  return db.prepare(`SELECT id, created_at, customer_name, phone, phone_alt, total, deposit_required, deposit_received, balance_remaining,
      payment_method, payment_status, payment_location, payment_point_id, payment_code_id, payment_receipt_id, payment_submitted_at, deposit_confirmed_at,
      deposit_confirmed_by, payment_reviewed_at, payment_reviewed_by, payment_rejection_reason
    FROM orders WHERE deposit_required IS NOT NULL ORDER BY created_at DESC`).all().map((r) => {
    const counts = receiptCounts.get(r.id);
    return {
      id: r.id, createdAt: r.created_at, customerName: r.customer_name, phone: r.phone, phoneAlt: r.phone_alt,
      total: r.total, depositRequired: r.deposit_required, depositReceived: r.deposit_received, balance: r.balance_remaining,
      method: r.payment_method, status: r.payment_status, location: r.payment_location, pointId: r.payment_point_id,
      cashCode: r.payment_code_id ? db.prepare("SELECT status FROM payment_codes WHERE id = ?").get(r.payment_code_id)?.status ?? null : null,
      cashReference: cashPaymentOf(r.id)?.reference ?? null,
      transactionId: lastConfirmedDeposit.get(r.id)?.id ?? null,
      receiptId: r.payment_receipt_id, receiptCount: counts.n, rejectedReceipts: counts.rejected ?? 0,
      submittedAt: r.payment_submitted_at, depositConfirmedAt: r.deposit_confirmed_at, depositConfirmedBy: r.deposit_confirmed_by,
      reviewedAt: r.payment_reviewed_at, reviewedBy: r.payment_reviewed_by, rejectionReason: r.payment_rejection_reason,
    };
  });
}
