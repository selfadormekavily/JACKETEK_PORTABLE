import type { CashPayment, Order } from "@/features/cart/types";
import type { DigitizedMetadata } from "@/features/embroidery/types";

/**
 * The admin API (server/index.mjs). Signing in exchanges the access key
 * for a session cookie (HttpOnly — this code never sees or stores it);
 * the browser then sends it with every admin request.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly missing: string[] = []
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`/api/admin${path}`, {
    ...init,
    credentials: "same-origin",
    // Marks state-changing requests as coming from this page (the server
    // refuses them otherwise).
    headers: { ...(init.headers ?? {}), "X-Jacketek-Admin": "1" },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string; missing?: string[] } | null;
    throw new ApiError(body?.error ?? `Request failed (${res.status}).`, res.status, body?.missing);
  }
  return res;
}

export async function login(key: string) {
  await call("/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
}

export async function logout() {
  await call("/logout", { method: "POST" }).catch(() => undefined);
}

/** True when this browser has a valid admin session. */
export async function hasSession() {
  try {
    await call("/session");
    return true;
  } catch {
    return false;
  }
}

export type OrderRow = {
  id: string;
  createdAt: string;
  customerName: string;
  phone: string;
  phoneAlt: string | null;
  total: number | null;
  paymentStatus: string | null;
  product: string;
  size: string;
  quantity: number;
  /** One line per jacket: "Body: Black · Wool Melton · Sleeves: …". */
  design: string[];
  paymentMethod: string;
  status: string;
  productionPdf: boolean;
};

export type Measurements = {
  size: string;
  chestWidthFlat: string;
  jacketLength: string;
  sleeveLength: string;
  source: string;
};

export type ProductionRecord = {
  generatedAt: string;
  files: { line: number; productionId: string; pdfName: string; artwork: string[]; gaps: string[] }[];
};

export async function fetchOrders() {
  const res = await call("/orders");
  return ((await res.json()) as { orders: OrderRow[] }).orders;
}

/** An auto-digitized embroidery design stored with the order (prototype). */
export type EmbroideryDesign = {
  line: number;
  elementId: string;
  designId: string;
  engine: string;
  createdAt: string;
  metadata: DigitizedMetadata;
};

export async function fetchOrder(id: string) {
  const res = await call(`/orders/${encodeURIComponent(id)}`);
  return (await res.json()) as {
    order: Order;
    measurements: (Measurements | null)[];
    production: ProductionRecord | null;
    rfq?: RfqLine[];
    embroidery: EmbroideryDesign[];
    embroideryError: string | null;
    transactions?: LedgerEntry[];
    receipts?: ReceiptEntry[];
    cashPayment?: CashPayment | null;
  };
}

/** The latest RFQ Tech Pack of an order line (revision null = none yet). */
export type RfqLine = { line: number; designId: string; revision: string | null; generatedAt?: string | null; warnings?: number | null };

/** Generates the next RFQ revision for an order line, from the stored order. */
export async function generateRfq(id: string, line: number) {
  const res = await call(`/orders/${encodeURIComponent(id)}/rfq`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ line }) });
  return (await res.json()) as { line: number; designId: string; revision: string; pages: number; errors: number; warnings: string[]; rfq: RfqLine[] };
}

/** The latest RFQ PDF of an order line (the session cookie authorises it). */
export const rfqPdfUrl = (id: string, line: number, inline = false) =>
  `/api/admin/orders/${encodeURIComponent(id)}/rfq/${line}/latest.pdf${inline ? "?inline=1" : ""}`;

/** A digitized design's file: the stitch preview, the DST, or its metadata. */
export const embroideryFileUrl = (id: string, designId: string, file: "preview.svg" | "design.dst" | "metadata.json") =>
  `/api/admin/orders/${encodeURIComponent(id)}/embroidery/${encodeURIComponent(designId)}/${file}`;

export async function generateProductionPdf(id: string) {
  const res = await call(`/orders/${encodeURIComponent(id)}/production-pdf`, { method: "POST" });
  return ((await res.json()) as { production: ProductionRecord }).production;
}

/** The PDF's address (the session cookie authorises it). */
export const productionPdfUrl = (id: string, pdfName: string, inline = false) =>
  `/api/admin/orders/${encodeURIComponent(id)}/production-pdf/${encodeURIComponent(pdfName)}${inline ? "?inline=1" : ""}`;

// ---------------------------------------------------------------------------
// Production Tech Pack — the active master (R2-CHG07), per jacket (server/productionTechpack/routes.mjs).
// The only production document the admin works with; RFQ and the legacy drawing stay server-side only.

export type JacketApproval = { orderId: string; line: number; jacketId: string; snapshotSha256: string; method: string; reference: string; approvedAt: string };
export type TechPackStatus = "PENDING" | "GENERATED" | "FAILED";
export type TechPackRecord = {
  jacketId: string;
  orderId: string;
  line: number;
  masterRevision: string;
  masterSha256: string;
  snapshotSha256: string;
  status: TechPackStatus;
  dir: string | null;
  pdfName: string | null;
  pdfSha256: string | null;
  pages: number | null;
  error: string | null;
  createdAt: string;
  generatedAt: string | null;
};
export type ProductionTechPackState = {
  approvals: JacketApproval[];
  techpacks: TechPackRecord[];
  master: { revision: string | null; approvalStatus?: string | null; error?: string };
  jackets: { line: number; jacketId: string; size: string | null }[];
};

/** The server's minimum length for a customer approval reference (routes.mjs). */
export const APPROVAL_REFERENCE_MIN = 5;

export async function fetchProductionTechPack(id: string) {
  const res = await call(`/orders/${encodeURIComponent(id)}/production-techpack`);
  return (await res.json()) as ProductionTechPackState;
}

/**
 * Generates (idempotently) the Production Tech Pack of one jacket. `line` is 1-based, as the API expects.
 * approvalReference records how/when the customer confirmed the final design; the server requires it when
 * the jacket has no recorded approval yet.
 */
export async function generateProductionTechPack(id: string, line: number, approvalReference?: string) {
  const res = await call(`/orders/${encodeURIComponent(id)}/production-techpack`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(approvalReference ? { line, approvalReference } : { line }),
  });
  return (await res.json()) as Omit<ProductionTechPackState, "master" | "jackets"> & { techpack: TechPackRecord & { reused?: boolean } };
}

/** A generated pack's PDF (the session cookie authorises it). The folder is the last part of the pack's dir. */
export const productionTechPackPdfUrl = (id: string, pack: Pick<TechPackRecord, "jacketId" | "dir">, inline = false) =>
  `/api/admin/orders/${encodeURIComponent(id)}/production-techpack/${encodeURIComponent(pack.jacketId)}/${encodeURIComponent(
    (pack.dir ?? "").split(/[\\/]/).pop() ?? ""
  )}/pdf${inline ? "?inline=1" : ""}`;

// ---------------------------------------------------------------------------
// Deposits and the payment ledger (server/payments.mjs)

export type LedgerEntry = {
  id: string;
  type: "DEPOSIT" | "BALANCE_PAYMENT" | "REFUND";
  method: string;
  amount: number;
  status: "PENDING" | "CONFIRMED" | "REJECTED" | "REFUNDED";
  createdAt: string;
  confirmedAt: string | null;
  reference: string | null;
  notes: string | null;
  actor: string | null;
  paymentPointId?: string | null;
  /** How it was recorded: CASHIER_PIN_QR / CASHIER_PIN_REFERENCE, CUSTOMER_UPLOAD, ADMIN_REVIEW, ADMIN_RECORDED. */
  source?: string | null;
};

/** One transfer screenshot of an order (all are kept: rejected ones stay on record). */
export type ReceiptEntry = {
  id: string;
  uploadedAt: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  amount: number;
  mimeType: string;
  bytes: number;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
};

/** A row of the Payments view: one order on the deposit model. */
export type PaymentRow = {
  id: string;
  createdAt: string;
  customerName: string;
  phone: string;
  phoneAlt: string | null;
  total: number;
  depositRequired: number;
  depositReceived: number;
  balance: number;
  method: string;
  status: string;
  location: string | null;
  pointId: string | null;
  /** Retired printed cash codes: the code's status (orders paid that way). */
  cashCode: string | null;
  /** Cash QR orders: the PAY-XXXXXX reference. */
  cashReference: string | null;
  /** The confirmed deposit's ledger id. */
  transactionId: string | null;
  receiptId: string | null;
  receiptCount: number;
  rejectedReceipts: number;
  submittedAt: string | null;
  depositConfirmedAt: string | null;
  depositConfirmedBy: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
};

export async function fetchPayments() {
  const res = await call("/payments");
  return ((await res.json()) as { payments: PaymentRow[] }).payments;
}

type PaymentResult = { payment: Order["payment"]; transactions: LedgerEntry[]; receipts: ReceiptEntry[] };
const postJson = (path: string, body: unknown) =>
  call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json() as Promise<PaymentResult>);

export const approveDeposit = (id: string, by: string) => postJson(`/orders/${encodeURIComponent(id)}/payment/approve`, { by });
export const rejectDeposit = (id: string, by: string, reason: string) => postJson(`/orders/${encodeURIComponent(id)}/payment/reject`, { by, reason });
export const recordBalance = (id: string, by: string, reference: string) =>
  postJson(`/orders/${encodeURIComponent(id)}/payment/balance`, { by, reference, method: "CASH_ON_DELIVERY" });

/** A transfer screenshot (the admin session cookie authorises it; never public). */
export const receiptUrl = (orderId: string, receiptId: string) => `/api/admin/orders/${encodeURIComponent(orderId)}/receipts/${encodeURIComponent(receiptId)}`;

// ---------------------------------------------------------------------------
// Support inbox (server/support.mjs)

export type SupportMessage = { id: string; sender: "CUSTOMER" | "ADMIN"; message: string; createdAt: string; readAt: string | null };
export type SupportCustomer = { kind: "account" | "guest"; name: string | null; email: string | null; phone: string | null; orderName?: string | null; orderPhone?: string | null };
export type SupportThreadRow = {
  id: string;
  status: "OPEN" | "CLOSED";
  orderId: string | null;
  /** True when the server confirmed the customer placed the order (older threads: an unverified mention). */
  orderVerified: boolean;
  customer: SupportCustomer;
  unread: number;
  updatedAt: string;
  createdAt: string;
  last: { sender: "CUSTOMER" | "ADMIN"; message: string; createdAt: string } | null;
};

export async function fetchSupportThreads() {
  const res = await call("/support");
  return (await res.json()) as { threads: SupportThreadRow[]; unread: number };
}
export async function fetchSupportThread(id: string) {
  const res = await call(`/support/${encodeURIComponent(id)}`);
  return (await res.json()) as {
    thread: Omit<SupportThreadRow, "unread" | "last" | "updatedAt"> & {
      order: { id: string; total: number | null; paymentStatus: string; paymentMethod: string; createdAt: string } | null;
    };
    messages: SupportMessage[];
  };
}
export async function replySupport(id: string, message: string) {
  const res = await call(`/support/${encodeURIComponent(id)}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
  return ((await res.json()) as { message: SupportMessage }).message;
}
export async function setSupportStatus(id: string, status: "OPEN" | "CLOSED") {
  await call(`/support/${encodeURIComponent(id)}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
}
