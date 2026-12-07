import type { JacketConfig } from "@/features/configurator";
import type { PaymentMethod, PaymentStatus } from "./payment";

export type { PaymentMethod, PaymentStatus } from "./payment";

/** The one product sold today. */
export const PRODUCT = { id: "graduation-jacket", name: "Graduation Jacket" } as const;

/** Jackets per cart line. */
export const MAX_QUANTITY = 99;

/**
 * A designed jacket in the cart. `config` is the configurator's complete
 * design, copied at the moment it was added — the full customisation
 * (colours, materials, buttons, zipper, every embroidery element with
 * its text/image, placement, offset, rotation, scale and thread, size,
 * fit), never a summary.
 */
export type CartItem = {
  id: string;
  productId: string;
  productName: string;
  config: JacketConfig;
  quantity: number;
  /** One jacket's price (base + embroidery surcharges), kept current from the pricing rules. */
  unitPrice: number | null;
  /** A small image of the jacket as designed (display only; not part of orders). */
  preview: string | null;
  addedAt: string;
};

export type CustomerDetails = {
  fullName: string;
  /** Primary phone (E.164 once the server has checked it). */
  phone: string;
  /** Alternative phone — required on orders placed since deposits (2026-12). */
  phoneAlt?: string;
};

export type DeliveryDetails = {
  city: string;
  area: string;
  address: string;
  notes: string;
};

/**
 * An order, as submitted. Each line carries the complete customisation
 * JSON (`customization`), for production (e.g. the drawing PDF).
 */
export type Order = {
  id: string;
  createdAt: string;
  status: "pending";
  items: {
    productId: string;
    productName: string;
    size: string | null;
    quantity: number;
    unitPrice: number | null;
    lineTotal: number | null;
    /** How the server priced one jacket (orders placed before prices were set have none). */
    priceBreakdown?: { basis: "individual" | "group"; base: number; surcharges: { placement: string; amount: number }[] };
    customization: JacketConfig;
  }[];
  pricing: {
    currency: string;
    subtotal: number | null;
    delivery: number | null;
    total: number | null;
    /** The 50 % deposit and what's left after it (orders since deposits). */
    deposit?: number;
    remaining?: number;
  };
  customer: CustomerDetails;
  delivery: DeliveryDetails;
  payment: OrderPayment;
};

/**
 * How an order is being paid. Orders placed before deposits have
 * { method: "cod" | "card", status: "due-on-delivery" | "pending" }.
 */
export type OrderPayment = {
  method: PaymentMethod | "cod" | "card";
  status: PaymentStatus | "due-on-delivery" | "pending";
  /** Cash: the payment point ("Book Center"). */
  location?: string | null;
  depositRequired?: number;
  depositReceived?: number;
  /** total − confirmed payments. */
  balance?: number;
  submittedAt?: string;
  depositConfirmedAt?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  rejectionReason?: string | null;
  /** Cash: the payment point's id (e.g. BOOK_CENTER_HAY_AL_JAMIAA). */
  pointId?: string | null;
  /** Orders paid with a retired printed cash code: that code's record (never the code itself). */
  cashCode?: { id: string; status: string; redeemedAt?: string | null } | null;
  /** The latest transfer screenshot. */
  receipt?: { id: string; uploadedAt: string; mimeType: string; bytes: number; status?: ReceiptStatus } | null;
  /** Cash orders (shown to their owner): the payment QR and its fallback reference. */
  cash?: CashPayment | null;
  /** Qi Card orders (shown to their owner): every screenshot sent, oldest first. */
  receipts?: { id: string; uploadedAt: string; status: ReceiptStatus; rejectionReason: string | null }[];
};

export type ReceiptStatus = "PENDING" | "APPROVED" | "REJECTED";

/**
 * A cash order's payment QR: `path` opens the cashier's page; `url` is the
 * full address when the server has a configured public address (otherwise
 * the page builds it from its own origin). `reference` is typed by hand if
 * the QR can't be scanned.
 */
export type CashPayment = { reference: string; path: string; url: string | null; pointId: string; status: "ACTIVE" | "USED" | "VOID" };
