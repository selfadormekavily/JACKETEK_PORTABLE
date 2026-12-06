// Deposits, cash codes, Qi Card receipts, admin review, the ledger and the
// support chat — backend integration tests (node:test).
//   npm run test:payments
// Starts the real server on a free port with an empty temporary DATA_DIR,
// creates a batch of cash codes with the real generator (CSV only), and
// talks to the server over HTTP as checkout / the admin / the widget would.
// The project's own server-data/ is never touched.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodePng } from "../../server/png.mjs";
import { loadShared } from "../../server/tsModule.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ADMIN_KEY = "test-admin-key-payments-0123";
const SECRET = "test-payment-code-secret-0123456789abcdef";
const DATA = mkdtempSync(join(tmpdir(), "jk-payments-"));

const freePort = () =>
  new Promise((ok, fail) => {
    const s = createServer();
    s.unref();
    s.on("error", fail);
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

let base = "";
let child;
let out = "";
let codes = [];
let admin = "";

const png = (w = 40, h = 30, v = 230) => `data:image/png;base64,${encodePng({ width: w, height: h, data: Buffer.alloc(w * h * 4, v) }).toString("base64")}`;
const JPEG = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]).toString("base64")}`;

/** A design with one paid sleeve zone (left middle, +10,000). */
const design = () => ({
  colours: { body: "fabric-dark-navy", sleeves: "leather-soya-milk", trim: "fabric-dark-navy" },
  materials: { body: "felt", sleeves: "leather" },
  buttons: "silver",
  zipper: false,
  size: "M",
  fit: "regular",
  embroidery: [{ id: "t1", kind: "text", text: "SAMI", placement: "leftSleeveMiddle", offset: [0, 0], rotation: 0, scale: 1, style: "satin", thread: "ivory", image: null }],
});

const order = (payment, overrides = {}) => ({
  items: [{ productId: "graduation-jacket", productName: "Graduation Jacket", size: "M", quantity: 1, unitPrice: 1, lineTotal: 1, customization: design() }],
  customer: { fullName: "Deposit Test", phone: "0770 123 4567", phoneAlt: "+9647801234567" },
  delivery: { city: "Baghdad", area: "Hay Al-Jamia", address: "Street 1, house 2", notes: "" },
  payment,
  ...overrides,
});

async function post(path, body, headers = {}) {
  const res = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", Connection: "close", ...headers }, body: JSON.stringify(body) });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, body: type.includes("json") ? await res.json() : null, headers: res.headers };
}
async function get(path, headers = {}) {
  const res = await fetch(base + path, { headers: { Connection: "close", ...headers } });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, body: type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()), headers: res.headers };
}
const adminGet = (path) => get(path, { Cookie: admin });
const adminPost = (path, body) => post(path, body, { Cookie: admin, "X-Jacketek-Admin": "1" });
const placeOrder = (body) => post("/api/orders", body);
const db = () => {
  const d = new DatabaseSync(join(DATA, "jacketek.db"), { readOnly: true });
  return d;
};
const orderCount = () => {
  const d = db();
  const n = d.prepare("SELECT COUNT(*) AS n FROM orders").get().n;
  d.close();
  return n;
};
let nextCode = 0;
const freshCode = () => codes[nextCode++];

before(async () => {
  const env = { ...process.env, DATA_DIR: DATA, PAYMENT_CODE_SECRET: SECRET };
  // The real generator: 100 codes, CSV only (no browser in CI).
  execFileSync(process.execPath, [join(ROOT, "scripts/payments/generate-cash-codes.mjs"), "100", "--no-pdf"], { cwd: ROOT, env, stdio: "pipe" });
  const dir = join(DATA, "payment-codes");
  const csv = readdirSync(dir).find((f) => f.endsWith(".csv"));
  const lines = readFileSync(join(dir, csv), "utf8").replace(/^﻿/, "").trim().split(/\r?\n/);
  assert.equal(lines[0], "Code,Batch,Status");
  codes = lines.slice(1).map((l) => l.split(",")[0]);

  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [join(ROOT, "server/index.mjs")], { cwd: ROOT, env: { ...env, PORT: String(port), ADMIN_KEY }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (c) => (out += c));
  child.stderr.on("data", (c) => (out += c));
  await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error(`server didn't start:\n${out}`)), 30_000);
    child.stdout.on("data", () => out.includes("JACKETEK server on") && (clearTimeout(timer), ok()));
    child.on("exit", (code) => (clearTimeout(timer), fail(new Error(`server exited (${code}):\n${out}`))));
  });
  const login = await post("/api/admin/login", { key: ADMIN_KEY });
  admin = login.headers.getSetCookie()[0].split(";")[0];
});

after(async () => {
  if (child && child.exitCode === null) await new Promise((ok) => (child.on("exit", ok), child.kill()));
  try {
    rmSync(DATA, { recursive: true, force: true });
  } catch {
    /* Windows may still hold the database briefly */
  }
});

describe("cash code generator", () => {
  test("100 unique codes, XXX-XXX-XXX, stored only as keyed hashes", () => {
    assert.equal(codes.length, 100);
    assert.equal(new Set(codes).size, 100);
    for (const c of codes) assert.match(c, /^\d{3}-\d{3}-\d{3}$/);
    const d = db();
    const rows = d.prepare("SELECT code_hash, status, batch_id FROM payment_codes").all();
    d.close();
    assert.equal(rows.length, 100);
    assert.ok(rows.every((r) => r.status === "AVAILABLE" && /^[0-9a-f]{64}$/.test(r.code_hash)));
    // No plaintext code anywhere in the database file.
    const raw = readFileSync(join(DATA, "jacketek.db")).toString("latin1");
    for (const c of codes.slice(0, 20)) {
      assert.ok(!raw.includes(c) && !raw.includes(c.replace(/-/g, "")), "plaintext code found in the database");
    }
  });
});

describe("order amounts (server-side)", () => {
  test("delivery 5,000; total includes it; deposit 50 %; remaining; client prices ignored", async () => {
    const S = await loadShared();
    assert.equal(S.DELIVERY_FEE_IQD, 5000);
    assert.deepEqual(S.orderAmounts(110000), { subtotal: 110000, delivery: 5000, total: 115000, deposit: 57500, remaining: 57500 });
    // An odd total rounds the deposit UP to a whole dinar; deposit + remaining = total.
    const odd = S.orderAmounts(100001);
    assert.equal(odd.deposit, 52501);
    assert.equal(odd.deposit + odd.remaining, odd.total);

    const r = await placeOrder({ ...order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl: png() } }), pricing: { subtotal: 1, delivery: 0, total: 1, deposit: 0 } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    // 100,000 + left middle sleeve 10,000 = 110,000; + 5,000 delivery.
    assert.deepEqual(r.body.order.pricing, { currency: "IQD", subtotal: 110000, delivery: 5000, total: 115000, deposit: 57500, remaining: 57500 });
    assert.equal(r.body.order.items[0].unitPrice, 110000);
  });

  test("two phone numbers are required, valid and different", async () => {
    const pay = { method: "QI_CARD_TRANSFER", receipt: { dataUrl: png() } };
    const before = orderCount();
    const missing = await placeOrder(order(pay, { customer: { fullName: "A B", phone: "07701234567" } }));
    assert.equal(missing.status, 400);
    assert.match(missing.body.error, /alternative phone number is required/);
    const invalid = await placeOrder(order(pay, { customer: { fullName: "A B", phone: "123", phoneAlt: "07801234567" } }));
    assert.equal(invalid.status, 400);
    assert.match(invalid.body.error, /primary phone number is required/);
    const same = await placeOrder(order(pay, { customer: { fullName: "A B", phone: "07701234567", phoneAlt: "+9647701234567" } }));
    assert.equal(same.status, 400);
    assert.match(same.body.error, /must be different/);
    assert.equal(orderCount(), before, "nothing stored");

    const ok = await placeOrder(order(pay));
    assert.equal(ok.status, 201);
    assert.equal(ok.body.order.customer.phone, "+9647701234567");
    assert.equal(ok.body.order.customer.phoneAlt, "+9647801234567");
    const d = db();
    const row = d.prepare("SELECT phone, phone_alt FROM orders WHERE id = ?").get(ok.body.order.id);
    d.close();
    assert.deepEqual({ ...row }, { phone: "+9647701234567", phone_alt: "+9647801234567" }, "stored in separate columns");
  });
});

describe("cash at Book Center", () => {
  let cashOrder;
  test("a valid code is redeemed: DEPOSIT_PAID, CASH_PAYMENT_POINT, Book Center, ledger CONFIRMED", async () => {
    const code = freshCode();
    const r = await placeOrder(order({ method: "CASH_PAYMENT_POINT", code }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    cashOrder = r.body.order;
    assert.equal(cashOrder.payment.method, "CASH_PAYMENT_POINT");
    assert.equal(cashOrder.payment.status, "DEPOSIT_PAID");
    assert.equal(cashOrder.payment.location, "Book Center");
    assert.equal(cashOrder.payment.depositReceived, 57500);
    assert.equal(cashOrder.payment.balance, 57500);
    assert.ok(cashOrder.payment.depositConfirmedAt);
    assert.equal(JSON.stringify(r.body).includes(code), false, "the code is never echoed");
    const d = db();
    const c = d.prepare("SELECT status, redeemed_order_id, redeemed_at FROM payment_codes WHERE redeemed_order_id = ?").get(cashOrder.id);
    const tx = d.prepare("SELECT type, method, amount_iqd, status FROM payment_transactions WHERE order_id = ?").all(cashOrder.id);
    d.close();
    assert.equal(c.status, "REDEEMED");
    assert.ok(c.redeemed_at);
    assert.deepEqual(tx.map((t) => ({ ...t })), [{ type: "DEPOSIT", method: "CASH_PAYMENT_POINT", amount_iqd: 57500, status: "CONFIRMED" }]);
    // Typed without dashes works too.
    const plain = await placeOrder(order({ method: "CASH_PAYMENT_POINT", code: freshCode().replace(/-/g, "") }));
    assert.equal(plain.status, 201);
  });

  test("an invalid code is refused with a neutral message and nothing is stored", async () => {
    const before = orderCount();
    let wrong;
    do wrong = `${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
    while (codes.includes(`${wrong.slice(0, 3)}-${wrong.slice(3, 6)}-${wrong.slice(6)}`));
    const r = await placeOrder(order({ method: "CASH_PAYMENT_POINT", code: wrong }));
    assert.equal(r.status, 400);
    assert.equal(r.body.code, "CODE_INVALID");
    const fmt = await placeOrder(order({ method: "CASH_PAYMENT_POINT", code: "12-34" }));
    assert.equal(fmt.status, 400);
    assert.equal(fmt.body.code, "CODE_FORMAT");
    assert.equal(orderCount(), before);
  });

  test("a redeemed code cannot be reused (same message as an unknown code)", async () => {
    const code = freshCode();
    assert.equal((await placeOrder(order({ method: "CASH_PAYMENT_POINT", code }))).status, 201);
    const again = await placeOrder(order({ method: "CASH_PAYMENT_POINT", code }));
    assert.equal(again.status, 400);
    assert.equal(again.body.code, "CODE_INVALID");
    assert.equal(again.body.error, "This payment code can't be used. Check the code on your receipt, or contact us.");
    assert.doesNotMatch(again.body.error, /already|redeemed|another|order/i);
  });

  test("simultaneous checkouts with one code: exactly one succeeds", async () => {
    const code = freshCode();
    const before = orderCount();
    const results = await Promise.all(Array.from({ length: 4 }, () => placeOrder(order({ method: "CASH_PAYMENT_POINT", code }))));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 400, 400, 400]);
    assert.equal(orderCount(), before + 1);
    const d = db();
    const n = d.prepare("SELECT COUNT(*) AS n FROM payment_transactions WHERE method = 'CASH_PAYMENT_POINT' AND reference = (SELECT id FROM payment_codes WHERE redeemed_order_id = ?)").get(results.find((r) => r.status === 201).body.order.id).n;
    d.close();
    assert.equal(n, 1);
  });

  test("the customer cannot mark an order paid", async () => {
    const r = await placeOrder({ ...order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl: png() }, status: "DEPOSIT_PAID" }), status: "paid" });
    assert.equal(r.status, 201);
    assert.equal(r.body.order.payment.status, "DEPOSIT_PENDING");
  });

  test("the balance is recorded by the admin → FULLY_PAID", async () => {
    const r = await adminPost(`/api/admin/orders/${cashOrder.id}/payment/balance`, { by: "Tester" });
    assert.equal(r.status, 200);
    assert.equal(r.body.payment.status, "FULLY_PAID");
    assert.equal(r.body.payment.balance, 0);
    assert.deepEqual(r.body.transactions.map((t) => [t.type, t.status, t.amount]), [["DEPOSIT", "CONFIRMED", 57500], ["BALANCE_PAYMENT", "CONFIRMED", 57500]]);
  });
});

describe("Qi Card transfer", () => {
  let qi;
  test("a receipt creates DEPOSIT_PENDING, stored privately (not under the website)", async () => {
    const r = await placeOrder(order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl: JPEG } }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    qi = r.body.order;
    assert.equal(qi.payment.method, "QI_CARD_TRANSFER");
    assert.equal(qi.payment.status, "DEPOSIT_PENDING");
    assert.equal(qi.payment.depositReceived, 0);
    assert.equal(qi.payment.receipt.mimeType, "image/jpeg");
    const files = readdirSync(join(DATA, "payment-receipts", qi.id));
    assert.equal(files.length, 1);
    assert.ok(!existsSync(join(ROOT, "dist", "payment-receipts")));
    const d = db();
    const rec = d.prepare("SELECT order_id, method, amount_iqd, uploaded_at FROM payment_receipts WHERE order_id = ?").get(qi.id);
    d.close();
    assert.equal(rec.method, "QI_CARD_TRANSFER");
    assert.equal(rec.amount_iqd, 57500);
  });

  test("only real JPG / PNG / WEBP images are accepted", async () => {
    const before = orderCount();
    const exe = `data:image/png;base64,${Buffer.concat([Buffer.from("MZ"), Buffer.alloc(300, 1)]).toString("base64")}`;
    const gif = `data:image/gif;base64,${Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(300, 1)]).toString("base64")}`;
    const lying = `data:image/webp;base64,${Buffer.from(png().split(",")[1], "base64").toString("base64")}`;
    const html = `data:text/html;base64,${Buffer.from("<script>alert(1)</script>".repeat(10)).toString("base64")}`;
    for (const dataUrl of [exe, gif, lying, html]) {
      const r = await placeOrder(order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl } }));
      assert.equal(r.status, 400, dataUrl.slice(0, 30));
      assert.equal(r.body.code, "RECEIPT_TYPE");
    }
    const none = await placeOrder(order({ method: "QI_CARD_TRANSFER" }));
    assert.equal(none.body.code, "RECEIPT_MISSING");
    const big = `data:image/png;base64,${Buffer.concat([Buffer.from(png().split(",")[1], "base64"), Buffer.alloc(7 * 1024 * 1024)]).toString("base64")}`;
    const tooBig = await placeOrder(order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl: big } }));
    assert.equal(tooBig.body.code, "RECEIPT_TOO_LARGE");
    assert.equal(orderCount(), before);
  });

  test("the receipt is admin-only", async () => {
    const path = `/api/admin/orders/${qi.id}/receipts/${qi.payment.receipt.id}`;
    assert.equal((await get(path)).status, 401);
    assert.equal((await get(path, { Cookie: "jk_session=nope; jk_support=nope" })).status, 401);
    const r = await adminGet(path);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/jpeg");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.match(r.headers.get("content-security-policy"), /sandbox/);
    // Approving needs the admin page's header too.
    assert.equal((await post(`/api/admin/orders/${qi.id}/payment/approve`, {}, { Cookie: admin })).status, 403);
    assert.equal((await post(`/api/admin/orders/${qi.id}/payment/approve`, {})).status, 401);
  });

  test("admin approval → DEPOSIT_PAID with approvedAt / approvedBy", async () => {
    const r = await adminPost(`/api/admin/orders/${qi.id}/payment/approve`, { by: "Sara" });
    assert.equal(r.status, 200);
    assert.equal(r.body.payment.status, "DEPOSIT_PAID");
    assert.equal(r.body.payment.depositReceived, 57500);
    assert.equal(r.body.payment.balance, 57500);
    assert.ok(r.body.payment.reviewedAt);
    assert.match(r.body.payment.reviewedBy, /^Sara \(session [0-9a-f]{8}\)$/);
    assert.deepEqual(r.body.transactions.map((t) => t.status), ["CONFIRMED"]);
    // Nothing left to review.
    assert.equal((await adminPost(`/api/admin/orders/${qi.id}/payment/approve`, {})).status, 409);
  });

  test("admin rejection → PAYMENT_REJECTED with the reason", async () => {
    const placed = await placeOrder(order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl: png() } }));
    const id = placed.body.order.id;
    const r = await adminPost(`/api/admin/orders/${id}/payment/reject`, { by: "Sara", reason: "Amount does not match" });
    assert.equal(r.status, 200);
    assert.equal(r.body.payment.status, "PAYMENT_REJECTED");
    assert.equal(r.body.payment.rejectionReason, "Amount does not match");
    assert.deepEqual(r.body.transactions.map((t) => t.status), ["REJECTED"]);
    const list = await adminGet("/api/admin/payments");
    const row = list.body.payments.find((p) => p.id === id);
    assert.equal(row.status, "PAYMENT_REJECTED");
    assert.equal(row.phoneAlt, "+9647801234567");
    assert.equal(row.total, 115000);
    assert.equal(row.depositRequired, 57500);
  });
});

describe("support chat", () => {
  const SAME = { "X-JACKETEK-Auth": "1" };
  let a = "";
  let threadId = "";
  test("a guest can start a conversation; messages are plain text", async () => {
    const xss = `<img src=x onerror=alert(1)> hello`;
    const r = await post("/api/support/messages", { message: xss }, SAME);
    assert.equal(r.status, 201);
    a = r.headers.getSetCookie()[0].split(";")[0];
    assert.match(a, /^jk_support=[0-9a-f]{64}$/);
    assert.equal(r.body.message.message, xss, "stored verbatim as text (rendered as text by the site)");
    const mine = await get("/api/support", { Cookie: a });
    assert.equal(mine.body.messages.length, 1);
    threadId = mine.body.thread.id;
  });

  test("guards: same-site header, empty, too long, repeats", async () => {
    assert.equal((await post("/api/support/messages", { message: "hi" }, { Cookie: a })).status, 403);
    assert.equal((await post("/api/support/messages", { message: "   " }, { ...SAME, Cookie: a })).status, 400);
    assert.equal((await post("/api/support/messages", { message: "x".repeat(2001) }, { ...SAME, Cookie: a })).status, 400);
    assert.equal((await post("/api/support/messages", { message: "Where is my order?" }, { ...SAME, Cookie: a })).status, 201);
    const repeat = await post("/api/support/messages", { message: "Where is my order?" }, { ...SAME, Cookie: a });
    assert.equal(repeat.status, 429);
  });

  test("another customer cannot read the conversation", async () => {
    const stranger = await get("/api/support");
    assert.deepEqual(stranger.body, { thread: null, messages: [], unread: 0 });
    const b = await post("/api/support/messages", { message: "I am B" }, SAME);
    const bCookie = b.headers.getSetCookie()[0].split(";")[0];
    const bView = await get("/api/support", { Cookie: bCookie });
    assert.notEqual(bView.body.thread.id, threadId);
    assert.deepEqual(bView.body.messages.map((m) => m.message), ["I am B"]);
    // A forged cookie gets nothing; the customer API never takes a thread id.
    assert.equal((await get("/api/support", { Cookie: `jk_support=${"0".repeat(64)}` })).body.thread, null);
    assert.equal((await get(`/api/support/${threadId}`, { Cookie: bCookie })).status, 405);
    // Customers can't reach the admin inbox.
    assert.equal((await get("/api/admin/support", { Cookie: bCookie })).status, 401);
  });

  test("the admin sees the inbox and replies; the customer receives it", async () => {
    const inbox = await adminGet("/api/admin/support");
    const t = inbox.body.threads.find((x) => x.id === threadId);
    assert.equal(t.unread, 2);
    assert.equal(t.status, "OPEN");
    const open = await adminGet(`/api/admin/support/${threadId}`);
    assert.equal(open.body.messages.length, 2);
    const reply = await adminPost(`/api/admin/support/${threadId}/messages`, { message: "It ships next week." });
    assert.equal(reply.status, 201);
    const mine = await get("/api/support", { Cookie: a });
    assert.equal(mine.body.unread, 1);
    assert.equal(mine.body.messages.at(-1).sender, "ADMIN");
    await post("/api/support/read", {}, { ...SAME, Cookie: a });
    assert.equal((await get("/api/support", { Cookie: a })).body.unread, 0);
    assert.equal((await adminGet("/api/admin/support")).body.threads.find((x) => x.id === threadId).unread, 0);
  });
});

describe("paid-zone notice is display only", () => {
  test("the notice's amount is the pricing rule's own surcharge; the price never changes because of it", async () => {
    const S = await loadShared();
    // The configurator notice reads zoneSurcharge (EMBROIDERY_SURCHARGES); the order is priced by priceJacket.
    assert.equal(S.EMBROIDERY_SURCHARGES.leftSleeveMiddle, 10000);
    assert.equal(S.priceJacket(design(), "individual").unitPrice, 110000);
  });
});

describe("cash code brute force", () => {
  test("repeated wrong codes from one client are slowed down", async () => {
    let status = 0;
    for (let i = 0; i < 12 && status !== 429; i++) {
      status = (await placeOrder(order({ method: "CASH_PAYMENT_POINT", code: "000-000-001" }))).status;
    }
    assert.equal(status, 429);
  });
});
