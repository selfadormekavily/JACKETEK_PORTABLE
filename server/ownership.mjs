// Who an order belongs to, as the SERVER knows it — never a raw order id
// sent by a browser.
//
// An order placed by a signed-in customer carries their user_id. Every order
// also records the key of the browser that placed it: a random value in the
// HttpOnly cookie jk_customer (created at checkout), stored on the order only
// as `browser:<sha256>`. A customer can read an order's status, upload a
// new transfer screenshot or link the order to support only if their account
// or this browser placed it.
import { createHash, randomBytes } from "node:crypto";
import { currentUser } from "./auth.mjs";
import { db } from "./orders.mjs";

const COOKIE = "jk_customer";
const COOKIE_DAYS = 365;

const cookieOf = (req) =>
  Object.fromEntries((req.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")).filter((p) => p.length === 2))[COOKIE];
const keyFor = (token) => `browser:${createHash("sha256").update(token).digest("hex")}`;

/**
 * This browser's owner key, or (create = true) a new one with the
 * Set-Cookie header that stores it. { key, cookie } — cookie null if it exists.
 */
export function browserKey(req, create) {
  const token = cookieOf(req);
  if (token && /^[a-f0-9]{64}$/.test(token)) return { key: keyFor(token), cookie: null };
  if (!create) return { key: null, cookie: null };
  const fresh = randomBytes(32).toString("hex");
  const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  return { key: keyFor(fresh), cookie: `${COOKIE}=${fresh}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=${COOKIE_DAYS * 86400}${secure}` };
}

const orderOwner = db.prepare("SELECT id, user_id, owner_key FROM orders WHERE id = ?");

/** True if the caller's account or browser placed this order. */
export function ownsOrder(req, orderId) {
  if (typeof orderId !== "string" || !orderId) return false;
  const row = orderOwner.get(orderId);
  if (!row) return false;
  const user = currentUser(req);
  if (user && row.user_id === user.id) return true;
  const { key } = browserKey(req, false);
  return Boolean(key && row.owner_key === key);
}

/** The caller's orders (newest first, at most 20): id, date, total, payment status. */
export function ownedOrders(req) {
  const user = currentUser(req);
  const { key } = browserKey(req, false);
  if (!user && !key) return [];
  return db
    .prepare(`SELECT id, created_at, total, payment_status FROM orders
      WHERE (? IS NOT NULL AND user_id = ?) OR (? IS NOT NULL AND owner_key = ?)
      ORDER BY created_at DESC LIMIT 20`)
    .all(user?.id ?? null, user?.id ?? null, key, key)
    .map((r) => ({ id: r.id, createdAt: r.created_at, total: r.total, paymentStatus: r.payment_status }));
}
