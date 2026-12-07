// Deposits, the cash payment QR + cashier PIN, Qi Card receipts (and their
// resubmission), admin review, the ledger, order ownership and the support
// chat — backend integration tests (node:test).
//   npm run test:payments
// Starts the real server on a free port with an empty temporary DATA_DIR, a
// random test cashier PIN (never the real one) and a test PUBLIC_APP_URL, and
// talks to it over HTTP as checkout / the customer / the cashier / the admin /
// the widget would. The project's own server-data/ is never touched.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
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
/** A random PIN for this run only (the real one lives in .env.local and never in tests). */
const PIN = String(randomInt(1e6, 1e7));
const PUBLIC = "https://pay.jacketek.test";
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
const placeOrder = (body, headers = {}) => post("/api/orders", body, headers);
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
/** A writable connection (the server keeps its own; SQLite serialises the writes). */
const writeDb = (fn) => {
  const d = new DatabaseSync(join(DATA, "jacketek.db"));
  d.exec("PRAGMA busy_timeout = 5000");
  try {
    return fn(d);
  } finally {
    d.close();
  }
};
const cookieOf = (res) => res.headers.getSetCookie().map((c) => c.split(";")[0]);
const CASH = { method: "CASH_PAYMENT_POINT" };
/** Places a cash order; returns { order, cookie } (the cookie makes you its owner). */
async function cashOrder(overrides = {}) {
  const r = await placeOrder(order(CASH, overrides));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { order: r.body.order, cookie: cookieOf(r).find((c) => c.startsWith("jk_customer=")) };
}
const tokenOf = (o) => o.payment.cash.path.split("/").pop();
const SAME = { "X-JACKETEK-Auth": "1" };
const cashier = (token) => get(`/api/cash-payment/verify/${token}`);
const confirmCash = (token, body) => post(`/api/cash-payment/verify/${token}/confirm`, body, SAME);
const cashTxs = (orderId) => {
  const d = db();
  const rows = d.prepare("SELECT type, method, amount_iqd, status, payment_point_id, source FROM payment_transactions WHERE order_id = ?").all(orderId).map((r) => ({ ...r }));
  d.close();
  return rows;
};

before(async () => {
  const env = { ...process.env, DATA_DIR: DATA, PAYMENT_CODE_SECRET: SECRET, BOOK_CENTER_CASHIER_PIN: PIN, PUBLIC_APP_URL: `${PUBLIC}/` };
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

describe("cash at Book Center: payment QR + cashier PIN", () => {
  let a; // { order, cookie }
  let tokenA = "";

  test("a cash order gets a secure payment QR token and a PAY- reference; nothing is paid yet", async () => {
    a = await cashOrder();
    const p = a.order.payment;
    assert.equal(p.method, "CASH_PAYMENT_POINT");
    assert.equal(p.status, "UNPAID");
    assert.equal(p.pointId, "BOOK_CENTER_HAY_AL_JAMIAA");
    assert.equal(p.location, "Book Center");
    assert.equal(p.depositRequired, 57500);
    assert.equal(p.depositReceived, 0);
    assert.equal(p.balance, 115000);
    assert.match(p.cash.reference, /^PAY-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
    assert.match(p.cash.path, /^\/cash-payment\/verify\/[A-Za-z0-9_-]{43}$/);
    tokenA = tokenOf(a.order);
    assert.ok(!tokenA.includes(a.order.id), "the token doesn't contain the order id");
    assert.deepEqual(cashTxs(a.order.id), [], "no ledger entry before the cashier confirms");
    // Only hashes are stored: neither the token nor the reference is in the database file.
    const d = db();
    const row = d.prepare("SELECT * FROM cash_payment_tokens WHERE order_id = ?").get(a.order.id);
    d.close();
    assert.match(row.token_hash, /^[0-9a-f]{64}$/);
    assert.match(row.reference_hash, /^[0-9a-f]{64}$/);
    assert.equal(row.status, "ACTIVE");
    const raw = readFileSync(join(DATA, "jacketek.db")).toString("latin1");
    assert.ok(!raw.includes(tokenA) && !raw.includes(p.cash.reference), "plaintext token / reference stored");
    // Each order gets its own token.
    const other = await cashOrder();
    assert.notEqual(tokenOf(other.order), tokenA);
    assert.notEqual(other.order.payment.cash.reference, p.cash.reference);
  });

  test("the QR URL uses the configured public address (never localhost) and never carries the PIN or amounts", async () => {
    const url = a.order.payment.cash.url;
    assert.equal(url, `${PUBLIC}${a.order.payment.cash.path}`);
    assert.ok(!url.includes("localhost") && !url.includes("127.0.0.1"));
    assert.ok(!url.includes(PIN), "PIN in the QR URL");
    assert.ok(!url.includes("57500") && !url.includes("deposit"), "amount in the QR URL");
    // The PIN is never in any response, nor in the server's log.
    assert.ok(!JSON.stringify(a.order).includes(PIN));
  });

  test("without PUBLIC_APP_URL the page builds the QR from its own origin; bad values are ignored", () => {
    const run = (value) =>
      execFileSync(process.execPath, ["--input-type=module", "-e", 'const p = await import("./server/payments.mjs"); process.stdout.write("@@" + JSON.stringify(p.publicBase()) + "@@")'], {
        cwd: ROOT,
        env: { ...process.env, DATA_DIR: mkdtempSync(join(tmpdir(), "jk-public-")), PUBLIC_APP_URL: value, PAYMENT_CODE_SECRET: SECRET },
        encoding: "utf8",
      }).match(/@@(.*)@@/)[1];
    assert.equal(JSON.parse(run("")), null);
    assert.equal(JSON.parse(run("https://abc123.ngrok-free.app/")), "https://abc123.ngrok-free.app");
    assert.equal(JSON.parse(run("javascript:alert(1)")), null);
    assert.equal(JSON.parse(run("not a url")), null);
  });

  test("the QR opens the cashier page: the order, the customer, the server's deposit; no PIN, no secrets", async () => {
    const r = await cashier(tokenA);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(r.headers.get("referrer-policy"), "no-referrer");
    const v = r.body.payment;
    assert.equal(v.state, "PAYABLE");
    assert.equal(v.orderId, a.order.id);
    assert.equal(v.customerName, "Deposit Test");
    assert.equal(v.phone, "+9647701234567");
    assert.equal(v.total, 115000);
    assert.equal(v.deposit, 57500);
    assert.equal(v.remaining, 57500);
    assert.equal(v.paymentStatus, "UNPAID");
    assert.deepEqual(v.paymentPoint, { id: "BOOK_CENTER_HAY_AL_JAMIAA", name: "Book Center" });
    assert.ok(!JSON.stringify(r.body).includes(PIN));
    // The typed reference finds the same order (any case / spacing).
    const ref = a.order.payment.cash.reference;
    const byRef = await get(`/api/cash-payment/reference/${encodeURIComponent(ref.toLowerCase().replace("-", " "))}`);
    assert.equal(byRef.status, 200);
    assert.equal(byRef.body.payment.orderId, a.order.id);
    assert.equal(byRef.body.payment.token, tokenA);
  });

  test("an unknown or malformed token / reference gets the same generic answer", async () => {
    const forged = tokenA.slice(0, -4) + (tokenA.endsWith("AAAA") ? "BBBB" : "AAAA");
    for (const t of [forged, "abc", "x".repeat(43)]) {
      const r = await cashier(t);
      assert.equal(r.status, 404, t);
      assert.equal(r.body.error, "This payment reference isn't valid.");
      assert.ok(!JSON.stringify(r.body).includes("order"), "no hint about other orders");
    }
    assert.equal((await get("/api/cash-payment/reference/PAY-222222")).status, 404);
    assert.equal((await confirmCash(forged, { pin: PIN })).status, 404);
  });

  test("a wrong PIN is refused with a neutral message and records nothing", async () => {
    const r = await confirmCash(tokenA, { pin: "0000000" });
    assert.equal(r.status, 403);
    assert.equal(r.body.error, "The confirmation PIN is incorrect.");
    assert.equal(r.body.code, "CASHIER_PIN_WRONG");
    assert.equal((await post(`/api/cash-payment/verify/${tokenA}/confirm`, { pin: PIN })).status, 403, "the page's same-site header is required");
    assert.deepEqual(cashTxs(a.order.id), []);
    assert.equal((await cashier(tokenA)).body.payment.paymentStatus, "UNPAID");
  });

  test("a client-sent amount is never used: a stale expected deposit is refused; extra fields are ignored", async () => {
    const stale = await confirmCash(tokenA, { pin: PIN, expectedDeposit: 1000 });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, "CASH_AMOUNT_CHANGED");
    assert.deepEqual(cashTxs(a.order.id), []);
  });

  test("the right PIN confirms exactly the server's deposit: DEPOSIT_PAID, ledger CONFIRMED, remaining updated", async () => {
    const r = await confirmCash(tokenA, { pin: PIN, expectedDeposit: 57500, amount: 1, amount_iqd: 1, status: "FULLY_PAID" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.payment.already, false);
    assert.equal(r.body.payment.state, "PAID");
    assert.equal(r.body.payment.confirmed.amount, 57500);
    assert.ok(r.body.payment.confirmed.at);
    assert.deepEqual(cashTxs(a.order.id), [
      { type: "DEPOSIT", method: "CASH_PAYMENT_POINT", amount_iqd: 57500, status: "CONFIRMED", payment_point_id: "BOOK_CENTER_HAY_AL_JAMIAA", source: "CASHIER_PIN_QR" },
    ]);
    const d = db();
    const o = d.prepare("SELECT payment_status, deposit_received, balance_remaining, deposit_confirmed_at, deposit_confirmed_by FROM orders WHERE id = ?").get(a.order.id);
    const t = d.prepare("SELECT status, used_at FROM cash_payment_tokens WHERE order_id = ?").get(a.order.id);
    d.close();
    assert.equal(o.payment_status, "DEPOSIT_PAID", "not FULLY_PAID: only the deposit was paid");
    assert.equal(o.deposit_received, 57500);
    assert.equal(o.balance_remaining, 57500);
    assert.ok(o.deposit_confirmed_at);
    assert.equal(o.deposit_confirmed_by, "Book Center cashier");
    assert.equal(t.status, "USED");
    // The customer's own page now shows it.
    const mine = await get(`/api/orders/${a.order.id}`, { Cookie: a.cookie });
    assert.equal(mine.body.order.payment.status, "DEPOSIT_PAID");
    assert.equal(mine.body.order.payment.depositReceived, 57500);
    assert.ok(!out.includes(PIN), "the PIN appears in the server log");
  });

  test("scanning again: 'already confirmed' with amount and time — no second deposit, ever", async () => {
    const view = await cashier(tokenA);
    assert.equal(view.body.payment.state, "PAID");
    assert.equal(view.body.payment.confirmed.amount, 57500);
    const again = await confirmCash(tokenA, { pin: PIN, expectedDeposit: 57500 });
    assert.equal(again.status, 200);
    assert.equal(again.body.payment.already, true);
    assert.equal(cashTxs(a.order.id).length, 1);
  });

  test("simultaneous confirmations of one order record exactly one deposit", async () => {
    const b = await cashOrder();
    const t = tokenOf(b.order);
    const results = await Promise.all(Array.from({ length: 4 }, () => confirmCash(t, { pin: PIN })));
    assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200]);
    assert.equal(results.filter((r) => r.body.payment.already === false).length, 1);
    assert.equal(cashTxs(b.order.id).length, 1);
    // The database itself refuses a second confirmed cash deposit for an order.
    assert.throws(() =>
      writeDb((d) =>
        d.prepare("INSERT INTO payment_transactions (id, order_id, type, method, amount_iqd, status, created_at) VALUES ('PT-dup', ?, 'DEPOSIT', 'CASH_PAYMENT_POINT', 1, 'CONFIRMED', 'x')").run(b.order.id)
      )
    );
  });

  test("one order's QR never confirms another order", async () => {
    const small = await cashOrder();
    const big = await cashOrder({ items: [{ productId: "graduation-jacket", productName: "Graduation Jacket", size: "L", quantity: 3, customization: design() }] });
    assert.notEqual(big.order.payment.depositRequired, small.order.payment.depositRequired);
    // The small order's token with the big order's amount: refused (the page is about another order).
    const wrong = await confirmCash(tokenOf(small.order), { pin: PIN, expectedDeposit: big.order.payment.depositRequired });
    assert.equal(wrong.status, 409);
    const ok = await confirmCash(tokenOf(small.order), { pin: PIN, expectedDeposit: small.order.payment.depositRequired });
    assert.equal(ok.body.payment.orderId, small.order.id);
    assert.equal(cashTxs(small.order.id).length, 1);
    assert.deepEqual(cashTxs(big.order.id), [], "the other order is untouched");
  });

  test("a cancelled (or voided) order can't be paid", async () => {
    const c = await cashOrder();
    writeDb((d) => d.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(c.order.id));
    const view = await cashier(tokenOf(c.order));
    assert.equal(view.status, 200);
    assert.equal(view.body.payment.state, "NOT_PAYABLE");
    assert.equal(view.body.payment.deposit, undefined, "no amount offered");
    const r = await confirmCash(tokenOf(c.order), { pin: PIN });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, "CASH_NOT_PAYABLE");
    assert.deepEqual(cashTxs(c.order.id), []);
    const v = await cashOrder();
    writeDb((d) => d.prepare("UPDATE cash_payment_tokens SET status = 'VOID' WHERE order_id = ?").run(v.order.id));
    assert.equal((await confirmCash(tokenOf(v.order), { pin: PIN })).status, 409);
  });

  test("the customer cannot mark an order paid", async () => {
    const r = await placeOrder({ ...order({ method: "CASH_PAYMENT_POINT", status: "DEPOSIT_PAID", depositReceived: 57500, code: "123-456-789" }), status: "paid" });
    assert.equal(r.status, 201);
    assert.equal(r.body.order.payment.status, "UNPAID");
    assert.equal(r.body.order.payment.depositReceived, 0);
    const q = await placeOrder({ ...order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl: png() }, status: "DEPOSIT_PAID" }), status: "paid" });
    assert.equal(q.body.order.payment.status, "DEPOSIT_PENDING");
  });

  test("the balance is recorded by the admin → FULLY_PAID", async () => {
    const r = await adminPost(`/api/admin/orders/${a.order.id}/payment/balance`, { by: "Tester" });
    assert.equal(r.status, 200);
    assert.equal(r.body.payment.status, "FULLY_PAID");
    assert.equal(r.body.payment.balance, 0);
    assert.deepEqual(r.body.transactions.map((t) => [t.type, t.status, t.amount]), [["DEPOSIT", "CONFIRMED", 57500], ["BALANCE_PAYMENT", "CONFIRMED", 57500]]);
  });

  test("the admin sees the cash QR payment: point, reference, transaction id — never the PIN", async () => {
    const list = await adminGet("/api/admin/payments");
    const row = list.body.payments.find((p) => p.id === a.order.id);
    assert.equal(row.method, "CASH_PAYMENT_POINT");
    assert.equal(row.pointId, "BOOK_CENTER_HAY_AL_JAMIAA");
    assert.equal(row.cashReference, a.order.payment.cash.reference);
    assert.match(row.transactionId, /^PT-/);
    assert.ok(row.depositConfirmedAt);
    assert.equal(row.depositConfirmedBy, "Book Center cashier");
    assert.equal(row.phoneAlt, "+9647801234567");
    const detail = await adminGet(`/api/admin/orders/${a.order.id}`);
    assert.equal(detail.body.cashPayment.reference, a.order.payment.cash.reference);
    assert.ok(!JSON.stringify(list.body).includes(PIN) && !JSON.stringify(detail.body).includes(PIN));
  });

  test("orders paid with a retired printed code stay readable (and get no QR)", async () => {
    const legacy = await placeOrder(order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl: png() } }));
    const id = legacy.body.order.id;
    // Shape the row as a v4 cash-code order was stored.
    writeDb((d) => {
      d.prepare("INSERT INTO payment_codes (id, code_hash, batch_id, status, created_at, redeemed_at, redeemed_order_id) VALUES ('PC-legacy', ?, 'B-OLD', 'REDEEMED', 'x', '2026-12-06T00:00:00Z', ?)").run("f".repeat(64), id);
      d.prepare("DELETE FROM payment_transactions WHERE order_id = ?").run(id);
      d.prepare("DELETE FROM payment_receipts WHERE order_id = ?").run(id);
      d.prepare("INSERT INTO payment_transactions (id, order_id, type, method, amount_iqd, status, created_at, confirmed_at, reference, actor) VALUES ('PT-legacy', ?, 'DEPOSIT', 'CASH_PAYMENT_POINT', 57500, 'CONFIRMED', 'x', '2026-12-06T00:00:00Z', 'PC-legacy', 'cash-code')").run(id);
      d.prepare("UPDATE orders SET payment_method = 'CASH_PAYMENT_POINT', payment_code_id = 'PC-legacy', payment_receipt_id = NULL, payment_location = 'Book Center', payment_status = 'DEPOSIT_PAID', deposit_received = 57500, balance_remaining = 57500 WHERE id = ?").run(id);
    });
    const detail = await adminGet(`/api/admin/orders/${id}`);
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.body.order.payment.cashCode, { id: "PC-legacy", status: "REDEEMED", redeemedAt: "2026-12-06T00:00:00Z" });
    assert.equal(detail.body.order.payment.status, "DEPOSIT_PAID");
    assert.equal(detail.body.cashPayment, null);
    const row = (await adminGet("/api/admin/payments")).body.payments.find((p) => p.id === id);
    assert.equal(row.cashCode, "REDEEMED");
    assert.equal(row.cashReference, null);
    // The old code checkout no longer exists: a code sent with a new order is ignored (no redemption).
    const r = await placeOrder(order({ method: "CASH_PAYMENT_POINT", code: "000-000-001" }));
    assert.equal(r.body.order.payment.status, "UNPAID");
  });

  test("repeated wrong PINs pause confirmations for 15 minutes (per QR and per phone)", async () => {
    const c = await cashOrder();
    const t = tokenOf(c.order);
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await confirmCash(t, { pin: `9${i}9${i}9${i}9` })).status);
    assert.deepEqual(statuses, [403, 403, 403, 403, 403, 429]);
    const locked = await confirmCash(t, { pin: PIN });
    assert.equal(locked.status, 429, "even the right PIN waits");
    assert.equal(locked.body.code, "CASHIER_PIN_LOCKED");
    assert.deepEqual(cashTxs(c.order.id), []);
    assert.equal((await cashier(t)).body.payment.state, "PAYABLE", "the order itself stays payable");
  });
});

describe("order ownership (the customer's own order only)", () => {
  test("the browser that placed an order can read it; anyone else gets 'not found'", async () => {
    const c = await cashOrder();
    assert.match(c.cookie, /^jk_customer=[0-9a-f]{64}$/);
    const mine = await get(`/api/orders/${c.order.id}`, { Cookie: c.cookie });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.order.payment.cash.reference, c.order.payment.cash.reference);
    assert.deepEqual(mine.body.order.items[0].customization.embroidery, [], "no artwork in the status view");
    assert.equal((await get(`/api/orders/${c.order.id}`)).status, 404);
    assert.equal((await get(`/api/orders/${c.order.id}`, { Cookie: `jk_customer=${"a".repeat(64)}` })).status, 404);
    assert.equal((await get("/api/orders/JK-NOPE-0000", { Cookie: c.cookie })).status, 404);
    // A second order from the same browser keeps the same owner key (no new cookie).
    const again = await placeOrder(order(CASH), { Cookie: c.cookie });
    assert.equal(again.status, 201);
    assert.equal(cookieOf(again).some((x) => x.startsWith("jk_customer=")), false);
    assert.equal((await get(`/api/orders/${again.body.order.id}`, { Cookie: c.cookie })).status, 200);
  });

  test("a signed-in customer reads their orders from any browser", async () => {
    const signup = await post("/api/auth/signup", { firstName: "Owner", lastName: "Test", method: "email", email: `owner-${Date.now()}@example.com`, password: "correct-horse-battery" }, SAME);
    assert.equal(signup.status, 201, JSON.stringify(signup.body));
    const session = cookieOf(signup)[0];
    const placed = await placeOrder(order(CASH), { Cookie: session });
    assert.equal(placed.status, 201);
    assert.equal((await get(`/api/orders/${placed.body.order.id}`, { Cookie: session })).status, 200);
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

describe("Qi Card: a rejected screenshot can be replaced", () => {
  let q; // { order, cookie }
  test("after a rejection the owner uploads a new one → DEPOSIT_PENDING; the rejected one is kept", async () => {
    const r = await placeOrder(order({ method: "QI_CARD_TRANSFER", receipt: { dataUrl: png(40, 30, 10) } }));
    q = { order: r.body.order, cookie: cookieOf(r).find((c) => c.startsWith("jk_customer=")) };
    const path = `/api/orders/${q.order.id}/payment/receipt`;
    // Not while the first one is still under review.
    const early = await post(path, { receipt: { dataUrl: png() } }, { ...SAME, Cookie: q.cookie });
    assert.equal(early.status, 409);
    assert.equal(early.body.code, "RECEIPT_NOT_NEEDED");

    await adminPost(`/api/admin/orders/${q.order.id}/payment/reject`, { by: "Sara", reason: "Blurry" });
    const rejected = await get(`/api/orders/${q.order.id}`, { Cookie: q.cookie });
    assert.equal(rejected.body.order.payment.status, "PAYMENT_REJECTED");
    assert.equal(rejected.body.order.payment.rejectionReason, "Blurry");

    // Only the owner, with the page's header, and only a real image.
    assert.equal((await post(path, { receipt: { dataUrl: png() } }, SAME)).status, 404);
    assert.equal((await post(path, { receipt: { dataUrl: png() } }, { Cookie: q.cookie })).status, 403);
    const gif = `data:image/gif;base64,${Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(300, 1)]).toString("base64")}`;
    assert.equal((await post(path, { receipt: { dataUrl: gif } }, { ...SAME, Cookie: q.cookie })).body.code, "RECEIPT_TYPE");

    const again = await post(path, { receipt: { dataUrl: png(40, 30, 99) } }, { ...SAME, Cookie: q.cookie });
    assert.equal(again.status, 201, JSON.stringify(again.body));
    assert.equal(again.body.order.payment.status, "DEPOSIT_PENDING");
    assert.deepEqual(again.body.order.payment.receipts.map((x) => x.status), ["REJECTED", "PENDING"]);
    assert.equal(again.body.order.payment.receipts[0].rejectionReason, "Blurry");
    // Both files exist: nothing was overwritten.
    const files = readdirSync(join(DATA, "payment-receipts", q.order.id));
    assert.equal(files.length, 2);
    assert.ok(files.every((f) => statSync(join(DATA, "payment-receipts", q.order.id, f)).size > 0));
  });

  test("the admin sees the full screenshot history and approves the new one", async () => {
    const detail = await adminGet(`/api/admin/orders/${q.order.id}`);
    assert.deepEqual(detail.body.receipts.map((r) => [r.status, r.rejectionReason]), [["REJECTED", "Blurry"], ["PENDING", null]]);
    assert.deepEqual(detail.body.transactions.map((t) => t.status), ["REJECTED", "PENDING"]);
    for (const r of detail.body.receipts) assert.equal((await adminGet(`/api/admin/orders/${q.order.id}/receipts/${r.id}`)).status, 200);
    const row = (await adminGet("/api/admin/payments")).body.payments.find((p) => p.id === q.order.id);
    assert.equal(row.receiptCount, 2);
    assert.equal(row.rejectedReceipts, 1);
    const ok = await adminPost(`/api/admin/orders/${q.order.id}/payment/approve`, { by: "Sara" });
    assert.equal(ok.body.payment.status, "DEPOSIT_PAID");
    assert.deepEqual(ok.body.receipts.map((r) => r.status), ["REJECTED", "APPROVED"]);
    // Paid: no more uploads.
    assert.equal((await post(`/api/orders/${q.order.id}/payment/receipt`, { receipt: { dataUrl: png() } }, { ...SAME, Cookie: q.cookie })).status, 409);
  });
});

describe("support: linking an order is verified by the server", () => {
  let mine; // { order, cookie }
  let theirs;
  test("support works without any order", async () => {
    const r = await post("/api/support/messages", { message: "Do you deliver to Basra?" }, SAME);
    assert.equal(r.status, 201);
    assert.equal(r.body.thread.orderId, null);
    assert.deepEqual((await get("/api/support/orders")).body.orders, []);
  });

  test("a customer can link their own order (and only theirs)", async () => {
    mine = await cashOrder();
    theirs = await cashOrder();
    const own = await get("/api/support/orders", { Cookie: mine.cookie });
    assert.deepEqual(own.body.orders.map((o) => o.id), [mine.order.id]);

    // Someone else's order id is refused — when starting a conversation, and when linking later.
    const steal = await post("/api/support/messages", { message: "About this order", orderId: theirs.order.id }, { ...SAME, Cookie: mine.cookie });
    assert.equal(steal.status, 403);
    assert.equal(steal.body.code, "SUPPORT_ORDER_NOT_YOURS");
    const sent = await post("/api/support/messages", { message: "Hello, about my order", orderId: mine.order.id }, { ...SAME, Cookie: mine.cookie });
    assert.equal(sent.status, 201);
    assert.equal(sent.body.thread.orderId, mine.order.id);
    const supportCookie = cookieOf(sent).find((c) => c.startsWith("jk_support="));
    const both = `${mine.cookie}; ${supportCookie}`;
    assert.equal((await post("/api/support/order", { orderId: theirs.order.id }, { ...SAME, Cookie: both })).status, 403);
    assert.equal((await post("/api/support/order", { orderId: "JK-261207-FAKE" }, { ...SAME, Cookie: both })).status, 403);
    // Unlink, then link again.
    assert.equal((await post("/api/support/order", { orderId: null }, { ...SAME, Cookie: both })).body.thread.orderId, null);
    assert.equal((await post("/api/support/order", { orderId: mine.order.id }, { ...SAME, Cookie: both })).body.thread.orderId, mine.order.id);

    // The admin sees it as verified, with the order's payment context.
    const threadId = (await get("/api/support", { Cookie: both })).body.thread.id;
    const t = (await adminGet(`/api/admin/support/${threadId}`)).body.thread;
    assert.equal(t.orderVerified, true);
    assert.equal(t.order.id, mine.order.id);
    assert.equal(t.order.paymentMethod, "CASH_PAYMENT_POINT");
    assert.equal(t.customer.orderName, "Deposit Test");
  });
});

describe("paid-zone notice is display only", () => {
  test("the notice's amount is the pricing rule's own surcharge; the price never changes because of it", async () => {
    const S = await loadShared();
    assert.equal(S.EMBROIDERY_SURCHARGES.leftSleeveMiddle, 10000);
    assert.equal(S.priceJacket(design(), "individual").unitPrice, 110000);
  });
});

describe("the cashier PIN stays on the server", () => {
  /** The configured PIN (from the real environment or .env.local), read without ever printing it. */
  const realPin = () => {
    if (process.env.BOOK_CENTER_CASHIER_PIN) return process.env.BOOK_CENTER_CASHIER_PIN.trim();
    const file = join(ROOT, ".env.local");
    if (!existsSync(file)) return null;
    const m = /^\s*BOOK_CENTER_CASHIER_PIN\s*=\s*["']?([^"'\r\n]+)/m.exec(readFileSync(file, "utf8"));
    return m ? m[1].trim() : null;
  };
  const filesUnder = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));

  test("not in the production bundle (dist/)", (t) => {
    const dist = join(ROOT, "dist");
    if (!existsSync(dist)) return t.skip("no dist/ — run `npm run build` first");
    const pins = [realPin(), PIN].filter(Boolean);
    for (const f of filesUnder(dist).filter((f) => /\.(js|html|css|json|map|txt)$/.test(f))) {
      const text = readFileSync(f, "utf8");
      for (const pin of pins) assert.ok(!text.includes(pin), `cashier PIN found in ${f}`);
      assert.ok(!text.includes("BOOK_CENTER_CASHIER_PIN"), `PIN setting name in ${f}`);
    }
  });

  test("not in any file Git tracks; its env file is ignored; the template has no value", () => {
    const pin = realPin();
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
    if (pin) {
      let hits = "";
      try {
        hits = execFileSync("git", ["grep", "-l", "-F", "-e", pin, "--", "."], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
      } catch (err) {
        if (err.status !== 1) throw err; // 1 = no match
      }
      assert.equal(hits, "", "the cashier PIN is in a tracked file");
    }
    assert.ok(!tracked.includes(".env.local"));
    assert.equal(execFileSync("git", ["check-ignore", ".env.local"], { cwd: ROOT, encoding: "utf8" }).trim(), ".env.local");
    assert.match(readFileSync(join(ROOT, ".env.example"), "utf8"), /^BOOK_CENTER_CASHIER_PIN=\r?$/m);
  });
});
