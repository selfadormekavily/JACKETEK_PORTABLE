// Deposit payments, the payment ledger, one-time cash codes and transfer
// receipts (schema: server/migrations.mjs v4).
//
//   payment_codes         one row per printed cash code: only a keyed hash of
//                         the code (HMAC-SHA256 with a server secret — a plain
//                         hash of 9 digits could be brute-forced from a stolen
//                         database), its batch and status AVAILABLE / REDEEMED / VOID
//   payment_receipts      a Qi Card transfer screenshot: metadata here, the
//                         image in <DATA_DIR>/payment-receipts/<orderId>/ —
//                         never served publicly, admin only
//   payment_transactions  THE ledger: every deposit / balance payment / refund
//                         with its method, amount, status and reference
//   orders.*              the order's payment summary, recomputed from the
//                         ledger whenever it changes (refreshOrderPayment)
//
// Rules: the server computes every amount (orderAmounts, shared with the
// website); a cash code is redeemed in the same transaction that stores the
// order (an invalid / used code stores nothing); a transfer is never "paid"
// until an admin approves it.
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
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
export const PAYMENT_LOCATION = "Book Center";

const RECEIPTS = join(DATA_DIR, "payment-receipts");
const now = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Cash codes

/**
 * The key cash codes are hashed with: PAYMENT_CODE_SECRET (32+ characters)
 * or, if unset, a random key created once in <DATA_DIR>/secrets/ (outside
 * Git and the website). Losing it voids every printed code.
 */
function codeSecret() {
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
const SECRET = codeSecret();

/** The keyed hash stored for a code (9 digits, no dashes). */
export const hashCode = (digits) => createHmac("sha256", SECRET).update(`jacketek-cash-code:${digits}`).digest("hex");

/** "123-456-789" / "123456789" / "123 456 789" → "123456789"; anything else → null. */
export function normaliseCode(raw) {
  if (typeof raw !== "string" || raw.length > 20) return null;
  const s = raw.trim();
  if (!/^[\d\s-]+$/.test(s)) return null;
  const digits = s.replace(/[\s-]/g, "");
  return /^\d{9}$/.test(digits) ? digits : null;
}

export const formatCode = (digits) => `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;

/** Codes nobody should be handed: one repeated digit, or a straight run (123456789 / 987654321). */
function weak(d) {
  if (/^(\d)\1{8}$/.test(d)) return true;
  const steps = [...d].slice(1).map((c, i) => Number(c) - Number(d[i]));
  return steps.every((s) => s === 1) || steps.every((s) => s === -1);
}

/**
 * Creates `count` new AVAILABLE codes in one batch (crypto.randomInt: a
 * CSPRNG, 9 independent digits; unique against every code ever issued) and
 * returns them in PLAINTEXT — the only time they exist unhashed. The caller
 * writes the printable sheet; nothing here stores the plaintext.
 */
export function generateCodes(count, batchId = `B-${now().slice(0, 10).replace(/-/g, "")}-${randomBytes(3).toString("hex").toUpperCase()}`) {
  if (!Number.isInteger(count) || count < 1 || count > 10000) throw new Error("count must be 1–10000");
  const taken = db.prepare("SELECT 1 FROM payment_codes WHERE code_hash = ?");
  const insert = db.prepare("INSERT INTO payment_codes (id, code_hash, batch_id, status, created_at) VALUES (?, ?, ?, 'AVAILABLE', ?)");
  const codes = [];
  const seen = new Set();
  db.exec("BEGIN IMMEDIATE");
  try {
    const at = now();
    while (codes.length < count) {
      const digits = String(randomInt(0, 1_000_000_000)).padStart(9, "0");
      if (weak(digits) || seen.has(digits)) continue;
      const hash = hashCode(digits);
      if (taken.get(hash)) continue;
      seen.add(digits);
      insert.run(`PC-${randomUUID()}`, hash, batchId, at);
      codes.push(formatCode(digits));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return { batchId, codes };
}

/** Marks a code VOID (lost / misprinted sheet). Returns true if an AVAILABLE code was voided. */
export function voidCode(raw) {
  const digits = normaliseCode(raw);
  if (!digits) return false;
  return db.prepare("UPDATE payment_codes SET status = 'VOID', voided_at = ? WHERE code_hash = ? AND status = 'AVAILABLE'").run(now(), hashCode(digits)).changes === 1;
}

export const codeCounts = () =>
  Object.fromEntries(db.prepare("SELECT status, COUNT(*) AS n FROM payment_codes GROUP BY status").all().map((r) => [r.status, r.n]));

// Wrong codes are slowed down per client: 8 failures per 15 minutes.
const codeFailures = new Map();
const FAIL_WINDOW = 15 * 60 * 1000;
export function checkCodeRate(ip) {
  const recent = (codeFailures.get(ip) ?? []).filter((t) => Date.now() - t < FAIL_WINDOW);
  codeFailures.set(ip, recent);
  if (recent.length >= 8) throw new HttpError(429, "Too many payment code attempts. Try again in 15 minutes.", { code: "CODE_RATE_LIMIT" });
}
const codeFailed = (ip) => codeFailures.set(ip, [...(codeFailures.get(ip) ?? []), Date.now()]);

/** One customer-facing message for every unusable code: never says whether (or by whom) it was used. */
export const CODE_INVALID = "This payment code can't be used. Check the code on your receipt, or contact us.";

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

// ---------------------------------------------------------------------------
// Placing an order's payment (inside createOrder's transaction)

const insertTx = db.prepare(`INSERT INTO payment_transactions
  (id, order_id, type, method, amount_iqd, status, created_at, confirmed_at, reference, notes, actor)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

/**
 * Validates the checkout's payment choice BEFORE anything is stored.
 * Returns a plan for recordPayment: { method, digits } or { method, receipt }.
 */
export function checkPayment(body, ip, shared) {
  const method = body?.payment?.method;
  if (method === METHOD.CASH) {
    checkCodeRate(ip);
    const digits = normaliseCode(body?.payment?.code);
    if (!digits) throw new HttpError(400, "Enter the 9-digit payment code from your receipt.", { code: "CODE_FORMAT" });
    return { method, digits, ip };
  }
  if (method === METHOD.QI) return { method, receipt: readReceipt(body?.payment?.receipt, { types: shared.RECEIPT_TYPES, maxBytes: shared.RECEIPT_MAX_BYTES }) };
  throw new HttpError(400, "Choose a payment method.", { code: "PAYMENT_METHOD" });
}

/** The order's payment record as first stored (before the ledger exists). */
export function initialPayment(plan, amounts, at) {
  return {
    method: plan.method,
    status: plan.method === METHOD.CASH ? STATUS.DEPOSIT_PAID : STATUS.DEPOSIT_PENDING,
    location: plan.method === METHOD.CASH ? PAYMENT_LOCATION : null,
    depositRequired: amounts.deposit,
    depositReceived: plan.method === METHOD.CASH ? amounts.deposit : 0,
    balance: plan.method === METHOD.CASH ? amounts.total - amounts.deposit : amounts.total,
    submittedAt: at,
    depositConfirmedAt: plan.method === METHOD.CASH ? at : null,
  };
}

/**
 * Runs inside the order's transaction: redeems the cash code atomically
 * (UPDATE … WHERE status = 'AVAILABLE' — of two simultaneous checkouts only
 * one can change the row), or stores the receipt; writes the ledger row and
 * the order's payment columns. Throws (→ the whole order is rolled back) on
 * an unusable code.
 */
export function recordPayment(order, plan, { userId = null } = {}) {
  const at = order.payment.submittedAt;
  const deposit = order.pricing.deposit;
  if (plan.method === METHOD.CASH) {
    const hash = hashCode(plan.digits);
    const code = db.prepare("SELECT id FROM payment_codes WHERE code_hash = ?").get(hash);
    const redeemed = code && db.prepare("UPDATE payment_codes SET status = 'REDEEMED', redeemed_at = ?, redeemed_order_id = ? WHERE id = ? AND status = 'AVAILABLE'").run(at, order.id, code.id).changes === 1;
    if (!redeemed) {
      codeFailed(plan.ip);
      throw new HttpError(400, CODE_INVALID, { code: "CODE_INVALID" });
    }
    order.payment.cashCode = { id: code.id, status: "REDEEMED" };
    insertTx.run(`PT-${randomUUID()}`, order.id, "DEPOSIT", METHOD.CASH, deposit, "CONFIRMED", at, at, code.id, `Cash at ${PAYMENT_LOCATION}`, "cash-code");
    db.prepare("UPDATE orders SET payment_location = ?, payment_code_id = ? WHERE id = ?").run(PAYMENT_LOCATION, code.id, order.id);
  } else {
    const id = `RC-${randomUUID()}`;
    const fileName = `${id}.${plan.receipt.ext}`;
    const dir = join(RECEIPTS, order.id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, fileName), plan.receipt.bytes, { flag: "wx" });
    // If the transaction fails after this, the file is removed (cleanupFailed).
    plan.writtenFile = join(dir, fileName);
    db.prepare(`INSERT INTO payment_receipts (id, order_id, user_id, method, amount_iqd, mime_type, bytes, sha256, file_name, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, order.id, userId, METHOD.QI, deposit, plan.receipt.type, plan.receipt.bytes.length, createHash("sha256").update(plan.receipt.bytes).digest("hex"), fileName, at);
    order.payment.receipt = { id, uploadedAt: at, mimeType: plan.receipt.type, bytes: plan.receipt.bytes.length };
    insertTx.run(`PT-${randomUUID()}`, order.id, "DEPOSIT", METHOD.QI, deposit, "PENDING", at, null, id, "Qi Card transfer — awaiting review", "customer");
    db.prepare("UPDATE orders SET payment_receipt_id = ? WHERE id = ?").run(id, order.id);
  }
  db.prepare("UPDATE orders SET phone_alt = ?, deposit_required = ?, payment_submitted_at = ?, user_id = COALESCE(user_id, ?) WHERE id = ?").run(order.customer.phoneAlt, deposit, at, userId, order.id);
  refreshOrderPayment(order.id);
  // The stored JSON matches the columns (cash code id / receipt id included).
  db.prepare("UPDATE orders SET data = ? WHERE id = ?").run(JSON.stringify(order), order.id);
}

/** Removes a receipt written by a transaction that then rolled back. */
export function cleanupFailed(plan) {
  if (plan?.writtenFile) rmSync(plan.writtenFile, { force: true });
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
  payment_code_id, payment_receipt_id, payment_submitted_at, deposit_confirmed_at, payment_reviewed_at, payment_reviewed_by, payment_rejection_reason, phone_alt
  FROM orders WHERE id = ?`);

/**
 * The order with its CURRENT payment state (the stored JSON is the order as
 * placed). Orders from before deposits come back untouched.
 */
export function withPayment(order) {
  if (!order) return order;
  const r = paymentRow.get(order.id);
  if (!r || r.deposit_required === null) return order;
  const code = r.payment_code_id ? db.prepare("SELECT id, status, redeemed_at FROM payment_codes WHERE id = ?").get(r.payment_code_id) : null;
  return {
    ...order,
    payment: {
      ...order.payment,
      method: r.payment_method,
      status: r.payment_status,
      location: r.payment_location,
      depositRequired: r.deposit_required,
      depositReceived: r.deposit_received,
      balance: r.balance_remaining,
      submittedAt: r.payment_submitted_at,
      depositConfirmedAt: r.deposit_confirmed_at,
      reviewedAt: r.payment_reviewed_at,
      reviewedBy: r.payment_reviewed_by,
      rejectionReason: r.payment_rejection_reason,
      cashCode: code ? { id: code.id, status: code.status, redeemedAt: code.redeemed_at } : null,
      receipt: order.payment?.receipt ?? null,
    },
  };
}

export const transactionsOf = (orderId) =>
  txsOf.all(orderId).map((t) => ({
    id: t.id, type: t.type, method: t.method, amount: t.amount_iqd, status: t.status, createdAt: t.created_at,
    confirmedAt: t.confirmed_at, reference: t.reference, notes: t.notes, actor: t.actor,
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

/** Approves the pending transfer deposit → DEPOSIT_PAID (approvedAt / approvedBy recorded). */
export function approveDeposit(orderId, by) {
  return inTx(() => {
    const tx = pendingDeposit(orderId);
    if (!tx) throw new HttpError(409, "There is no deposit waiting for review on this order.");
    const at = now();
    db.prepare("UPDATE payment_transactions SET status = 'CONFIRMED', confirmed_at = ?, actor = ? WHERE id = ?").run(at, by, tx.id);
    db.prepare("UPDATE orders SET payment_reviewed_at = ?, payment_reviewed_by = ?, payment_rejection_reason = NULL WHERE id = ?").run(at, by, orderId);
    return refreshOrderPayment(orderId);
  });
}

/** Rejects the pending transfer deposit → PAYMENT_REJECTED (with an optional reason). */
export function rejectDeposit(orderId, by, reason) {
  return inTx(() => {
    const tx = pendingDeposit(orderId);
    if (!tx) throw new HttpError(409, "There is no deposit waiting for review on this order.");
    const at = now();
    db.prepare("UPDATE payment_transactions SET status = 'REJECTED', actor = ?, notes = ? WHERE id = ?").run(by, reason || tx.notes, tx.id);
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
    insertTx.run(`PT-${randomUUID()}`, orderId, "BALANCE_PAYMENT", method, row.balance_remaining, "CONFIRMED", at, at, reference || null, "Balance received", by);
    return refreshOrderPayment(orderId);
  });
}

/** Every order on the deposit model, newest first, for the admin's Payments view. */
export function paymentOverview() {
  return db.prepare(`SELECT id, created_at, customer_name, phone, phone_alt, total, deposit_required, deposit_received, balance_remaining,
      payment_method, payment_status, payment_location, payment_code_id, payment_receipt_id, payment_submitted_at, deposit_confirmed_at,
      payment_reviewed_at, payment_reviewed_by, payment_rejection_reason
    FROM orders WHERE deposit_required IS NOT NULL ORDER BY created_at DESC`).all().map((r) => ({
    id: r.id, createdAt: r.created_at, customerName: r.customer_name, phone: r.phone, phoneAlt: r.phone_alt,
    total: r.total, depositRequired: r.deposit_required, depositReceived: r.deposit_received, balance: r.balance_remaining,
    method: r.payment_method, status: r.payment_status, location: r.payment_location,
    cashCode: r.payment_code_id ? db.prepare("SELECT status FROM payment_codes WHERE id = ?").get(r.payment_code_id)?.status ?? null : null,
    receiptId: r.payment_receipt_id, submittedAt: r.payment_submitted_at, depositConfirmedAt: r.deposit_confirmed_at,
    reviewedAt: r.payment_reviewed_at, reviewedBy: r.payment_reviewed_by, rejectionReason: r.payment_rejection_reason,
  }));
}
