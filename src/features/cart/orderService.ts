import type { OrderRequest } from "./order";
import type { Order } from "./types";

/**
 * Where orders go: the JACKETEK server (server/index.mjs), which checks
 * the order, gives it its ID, prices and date, and stores it — with each
 * jacket's complete customisation — for the admin.
 *
 * The server shows an order only to its owner (the account or browser that
 * placed it): the confirmation page reads the live order — payment status,
 * the cash payment QR, transfer screenshots — and falls back to the copy
 * kept on this device if the server can't be reached.
 */
const PLACED_KEY = "jacketek-placed-orders-v1";

/**
 * Why an order couldn't be placed, for the checkout to word in the
 * customer's language: the server couldn't be reached, or it refused the
 * order (with its own English message, if it gave one). `message` keeps
 * the English wording.
 */
export class OrderSubmitError extends Error {
  constructor(
    readonly reason: "network" | "rejected",
    message: string,
    readonly serverMessage: string | null = null
  ) {
    super(message);
    this.name = "OrderSubmitError";
  }
}

export async function submitOrder(order: OrderRequest): Promise<Order> {
  let res: Response;
  try {
    res = await fetch("/api/orders", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: order.items, customer: order.customer, delivery: order.delivery, payment: order.payment }),
    });
  } catch {
    throw new OrderSubmitError("network", "We couldn't reach our server. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => null)) as { order?: Order; error?: string } | null;
  if (!res.ok || !body?.order)
    throw new OrderSubmitError("rejected", body?.error ?? "Your order couldn't be placed. Please try again.", body?.error ?? null);
  rememberPlaced(body.order);
  return body.order;
}

/**
 * The order as the server has it now (its owner only), else this device's
 * copy; null if neither exists. `live` is false for the offline copy.
 */
export async function getOrder(orderId: string): Promise<{ order: Order; live: boolean } | null> {
  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { credentials: "same-origin", cache: "no-store" });
    if (res.ok) {
      const body = (await res.json()) as { order?: Order };
      if (body.order) {
        rememberPlaced(body.order);
        return { order: body.order, live: true };
      }
    }
  } catch {
    /* offline: the copy below */
  }
  const copy = readPlaced().find((o) => o.id === orderId);
  return copy ? { order: copy, live: false } : null;
}

/** A new transfer screenshot after the previous one was rejected. Returns the updated order. */
export async function resubmitReceipt(orderId: string, dataUrl: string): Promise<Order> {
  let res: Response;
  try {
    res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/payment/receipt`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-JACKETEK-Auth": "1" },
      body: JSON.stringify({ receipt: { dataUrl } }),
    });
  } catch {
    throw new OrderSubmitError("network", "We couldn't reach our server. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => null)) as { order?: Order; error?: string } | null;
  if (!res.ok || !body?.order) throw new OrderSubmitError("rejected", body?.error ?? "The screenshot couldn't be sent.", body?.error ?? null);
  rememberPlaced(body.order);
  return body.order;
}

function readPlaced(): Order[] {
  try {
    const raw = localStorage.getItem(PLACED_KEY);
    return raw ? (JSON.parse(raw) as Order[]) : [];
  } catch {
    return [];
  }
}

function rememberPlaced(order: Order) {
  // Without the design data: the confirmation only shows a summary.
  const copy: Order = { ...order, items: order.items.map((i) => ({ ...i, customization: { ...i.customization, embroidery: [] } })) };
  try {
    localStorage.setItem(PLACED_KEY, JSON.stringify([copy, ...readPlaced().filter((o) => o.id !== order.id)].slice(0, 5)));
  } catch {
    /* the confirmation still gets the order via navigation state */
  }
}
