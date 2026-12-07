// Customer support chat (schema: server/migrations.mjs v4).
//
//   support_threads   one conversation per customer: a signed-in account
//                     (owner_key "user:<id>") or, for guests, this browser
//                     (owner_key "anon:<sha256 of the jk_support cookie>")
//   support_messages  CUSTOMER / ADMIN messages, plain text only
//
// A customer only ever reaches THEIR OWN thread: no route takes a thread id
// from the customer. An order is linked to a thread only if the server
// confirms the caller placed it (server/ownership.mjs); linking is optional. Messages are stored as plain text (the website renders
// them as text, never HTML), capped in length and rate-limited.
// Delivery is by polling while the widget / admin inbox is open.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import "./migrations.mjs";
import { checkSameSite, currentUser } from "./auth.mjs";
import { HttpError, readJsonBody, send } from "./http.mjs";
import { db } from "./orders.mjs";
import { ownedOrders, ownsOrder } from "./ownership.mjs";

export const MESSAGE_MAX = 2000;
const COOKIE = "jk_support";
const COOKIE_DAYS = 180;
const now = () => new Date().toISOString();

const cookieOf = (req) =>
  Object.fromEntries((req.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")).filter((p) => p.length === 2))[COOKIE];
const sha = (s) => createHash("sha256").update(s).digest("hex");

/** Plain text: no control characters (newlines kept), at most 3 blank lines in a row, trimmed. */
export function cleanMessage(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function readMessage(body) {
  const message = cleanMessage(body?.message);
  if (!message) throw new HttpError(400, "Write a message first.", { code: "MESSAGE_EMPTY" });
  if (message.length > MESSAGE_MAX) throw new HttpError(400, `Messages can be up to ${MESSAGE_MAX} characters.`, { code: "MESSAGE_TOO_LONG" });
  return message;
}

/** The caller's identity: their account, else this browser's support cookie (created on demand). */
function ownerOf(req, create) {
  const user = currentUser(req);
  if (user) return { key: `user:${user.id}`, userId: user.id, cookie: null };
  const token = cookieOf(req);
  if (token && /^[a-f0-9]{64}$/.test(token)) return { key: `anon:${sha(token)}`, userId: null, cookie: null };
  if (!create) return null;
  const fresh = randomBytes(32).toString("hex");
  const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  return {
    key: `anon:${sha(fresh)}`,
    userId: null,
    cookie: `${COOKIE}=${fresh}; HttpOnly; SameSite=Lax; Path=/api/support; Max-Age=${COOKIE_DAYS * 86400}${secure}`,
  };
}

const threadOf = (key) => db.prepare("SELECT * FROM support_threads WHERE owner_key = ? ORDER BY last_message_at DESC LIMIT 1").get(key);
const messagesOf = (threadId) =>
  db.prepare("SELECT id, sender_type, message, created_at, read_at FROM support_messages WHERE thread_id = ? ORDER BY created_at, id").all(threadId)
    .map((m) => ({ id: m.id, sender: m.sender_type, message: m.message, createdAt: m.created_at, readAt: m.read_at }));

const publicThread = (t) => ({ id: t.id, status: t.status, orderId: t.order_verified ? t.order_id : null });

/**
 * The order the customer asks to link: undefined (no change), null (none),
 * or an id the caller owns. Anything else is refused — a raw id from the
 * browser is never trusted.
 */
function linkedOrder(req, body) {
  if (body?.orderId === undefined) return undefined;
  if (body.orderId === null || body.orderId === "") return null;
  if (!ownsOrder(req, body.orderId)) throw new HttpError(403, "That order can't be linked to your conversation.", { code: "SUPPORT_ORDER_NOT_YOURS" });
  return body.orderId;
}

// Spam guards: per thread 8 messages a minute and no identical repeat within 2 minutes;
// per client address 5 new conversations an hour.
const recentSends = new Map();
const recentThreads = new Map();
function rateCheck(map, key, limit, windowMs) {
  const list = (map.get(key) ?? []).filter((t) => Date.now() - t < windowMs);
  if (list.length >= limit) throw new HttpError(429, "You're sending messages too quickly. Please wait a moment.", { code: "SUPPORT_RATE_LIMIT" });
  list.push(Date.now());
  map.set(key, list);
}

function insertMessage(threadId, sender, message) {
  const at = now();
  const id = `SM-${randomUUID()}`;
  db.prepare("INSERT INTO support_messages (id, thread_id, sender_type, message, created_at) VALUES (?, ?, ?, ?, ?)").run(id, threadId, sender, message, at);
  db.prepare("UPDATE support_threads SET updated_at = ?, last_message_at = ? WHERE id = ?").run(at, at, threadId);
  return { id, sender, message, createdAt: at, readAt: null };
}

// ---------------------------------------------------------------------------
// Customer routes: /api/support

export async function handleSupport(req, res, path) {
  // The orders the caller may link (their account's / this browser's).
  if (path === "/api/support/orders" && req.method === "GET") return send(res, 200, { orders: ownedOrders(req) });
  if (path === "/api/support" && req.method === "GET") {
    const owner = ownerOf(req, false);
    const thread = owner && threadOf(owner.key);
    if (!thread) return send(res, 200, { thread: null, messages: [], unread: 0 });
    const messages = messagesOf(thread.id);
    return send(res, 200, { thread: publicThread(thread), messages, unread: messages.filter((m) => m.sender === "ADMIN" && !m.readAt).length });
  }
  if (req.method !== "POST") throw new HttpError(405, "Method not allowed.");
  checkSameSite(req);

  if (path === "/api/support/messages") {
    const body = await readJsonBody(req, 16 * 1024);
    const message = readMessage(body);
    const owner = ownerOf(req, true);
    let thread = threadOf(owner.key);
    const orderId = linkedOrder(req, body);
    if (!thread) {
      rateCheck(recentThreads, req.socket.remoteAddress ?? "?", 5, 60 * 60 * 1000);
      const at = now();
      thread = { id: `ST-${randomUUID()}`, owner_key: owner.key, user_id: owner.userId, order_id: orderId ?? null, order_verified: orderId ? 1 : 0, status: "OPEN" };
      db.prepare("INSERT INTO support_threads (id, owner_key, user_id, order_id, order_verified, status, created_at, updated_at, last_message_at) VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)")
        .run(thread.id, owner.key, owner.userId, thread.order_id, thread.order_verified, at, at, at);
    } else {
      const last = db.prepare("SELECT message, created_at FROM support_messages WHERE thread_id = ? AND sender_type = 'CUSTOMER' ORDER BY created_at DESC LIMIT 1").get(thread.id);
      if (last && last.message === message && Date.now() - Date.parse(last.created_at) < 120_000)
        throw new HttpError(429, "You've just sent that message.", { code: "SUPPORT_DUPLICATE" });
      // A customer writing again reopens the conversation (with the verified order they chose, if any).
      db.prepare("UPDATE support_threads SET status = 'OPEN' WHERE id = ?").run(thread.id);
      if (orderId !== undefined) {
        db.prepare("UPDATE support_threads SET order_id = ?, order_verified = ? WHERE id = ?").run(orderId, orderId ? 1 : 0, thread.id);
        thread = { ...thread, order_id: orderId, order_verified: orderId ? 1 : 0 };
      }
    }
    rateCheck(recentSends, thread.id, 8, 60_000);
    const sent = insertMessage(thread.id, "CUSTOMER", message);
    return send(res, 201, { thread: publicThread({ ...thread, status: "OPEN" }), message: sent }, owner.cookie ? { "Set-Cookie": owner.cookie } : {});
  }

  // Link (or unlink, orderId: null) one of the caller's orders to their conversation.
  if (path === "/api/support/order") {
    const body = await readJsonBody(req, 1024);
    const orderId = linkedOrder(req, body);
    if (orderId === undefined) throw new HttpError(400, "Choose an order.");
    const owner = ownerOf(req, false);
    const thread = owner && threadOf(owner.key);
    if (!thread) throw new HttpError(404, "Send a message first.");
    db.prepare("UPDATE support_threads SET order_id = ?, order_verified = ?, updated_at = ? WHERE id = ?").run(orderId, orderId ? 1 : 0, now(), thread.id);
    return send(res, 200, { thread: publicThread({ ...thread, order_id: orderId, order_verified: orderId ? 1 : 0 }) });
  }

  if (path === "/api/support/read") {
    const owner = ownerOf(req, false);
    const thread = owner && threadOf(owner.key);
    if (thread) db.prepare("UPDATE support_messages SET read_at = ? WHERE thread_id = ? AND sender_type = 'ADMIN' AND read_at IS NULL").run(now(), thread.id);
    return send(res, 200, { ok: true });
  }
  throw new HttpError(404, "Not found.");
}

// ---------------------------------------------------------------------------
// Admin routes: /api/admin/support (requireAdmin has already run)

const customerOf = (t) => {
  if (t.user_id) {
    const u = db.prepare("SELECT first_name, last_name, email, phone_e164 FROM users WHERE id = ?").get(t.user_id);
    if (u) return { kind: "account", name: `${u.first_name} ${u.last_name}`.trim(), email: u.email ?? null, phone: u.phone_e164 ?? null };
  }
  // Only a verified link names the customer from the order.
  const order = t.order_id && t.order_verified ? db.prepare("SELECT customer_name, phone FROM orders WHERE id = ?").get(t.order_id) : null;
  return { kind: "guest", name: null, email: null, phone: null, orderName: order?.customer_name ?? null, orderPhone: order?.phone ?? null };
};

export async function handleAdminSupport(req, res, parts) {
  // /api/admin/support
  if (parts.length === 3 && req.method === "GET") {
    const threads = db.prepare("SELECT * FROM support_threads ORDER BY (status = 'OPEN') DESC, last_message_at DESC LIMIT 300").all().map((t) => {
      const last = db.prepare("SELECT sender_type, message, created_at FROM support_messages WHERE thread_id = ? ORDER BY created_at DESC, id DESC LIMIT 1").get(t.id);
      const unread = db.prepare("SELECT COUNT(*) AS n FROM support_messages WHERE thread_id = ? AND sender_type = 'CUSTOMER' AND read_at IS NULL").get(t.id).n;
      return {
        id: t.id, status: t.status, orderId: t.order_id, orderVerified: Boolean(t.order_verified), customer: customerOf(t), unread, updatedAt: t.last_message_at, createdAt: t.created_at,
        last: last ? { sender: last.sender_type, message: last.message.slice(0, 160), createdAt: last.created_at } : null,
      };
    });
    return send(res, 200, { threads, unread: threads.reduce((n, t) => n + t.unread, 0) });
  }
  const id = parts[3];
  const thread = id && db.prepare("SELECT * FROM support_threads WHERE id = ?").get(id);
  if (!thread) throw new HttpError(404, "Conversation not found.");
  if (parts.length === 4 && req.method === "GET") {
    db.prepare("UPDATE support_messages SET read_at = ? WHERE thread_id = ? AND sender_type = 'CUSTOMER' AND read_at IS NULL").run(now(), id);
    const order = thread.order_id && thread.order_verified
      ? db.prepare("SELECT id, total, payment_status, payment_method, created_at FROM orders WHERE id = ?").get(thread.order_id)
      : null;
    return send(res, 200, {
      thread: {
        id: thread.id, status: thread.status, orderId: thread.order_id, orderVerified: Boolean(thread.order_verified), customer: customerOf(thread), createdAt: thread.created_at,
        order: order ? { id: order.id, total: order.total, paymentStatus: order.payment_status, paymentMethod: order.payment_method, createdAt: order.created_at } : null,
      },
      messages: messagesOf(id),
    });
  }
  if (parts[4] === "messages" && parts.length === 5 && req.method === "POST") {
    const message = readMessage(await readJsonBody(req, 16 * 1024));
    return send(res, 201, { message: insertMessage(id, "ADMIN", message) });
  }
  if (parts[4] === "status" && parts.length === 5 && req.method === "POST") {
    const { status } = await readJsonBody(req, 1024);
    if (status !== "OPEN" && status !== "CLOSED") throw new HttpError(400, "Status must be OPEN or CLOSED.");
    db.prepare("UPDATE support_threads SET status = ?, updated_at = ? WHERE id = ?").run(status, now(), id);
    return send(res, 200, { ok: true, status });
  }
  throw new HttpError(404, "Not found.");
}
