/**
 * Payment — the deposit model shared by checkout, the confirmation page,
 * the admin and the server (src/features/production/server.ts).
 *
 * Every order is paid 50 % up front (DEPOSIT_RATE, see pricing.ts
 * orderAmounts) by one of two methods:
 *   CASH_PAYMENT_POINT  cash at a payment point (Book Center). After checkout
 *                       the customer gets a payment QR (and a short PAY-XXXXXX
 *                       reference); the cashier scans it, collects the deposit
 *                       shown — read from the server — and confirms it with the
 *                       payment point's PIN. The PIN lives only on the server.
 *   QI_CARD_TRANSFER    a transfer to the Qi Card wallet; the customer uploads
 *                       a screenshot, and the deposit stays PENDING until an
 *                       admin approves it (after a rejection: a new screenshot).
 * Orders paid with the retired printed cash codes keep that record.
 */

export const PAYMENT_METHODS = ["CASH_PAYMENT_POINT", "QI_CARD_TRANSFER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Where a deposit stands. Orders placed before deposits keep their old status ("due-on-delivery"). */
export type PaymentStatus = "UNPAID" | "DEPOSIT_PENDING" | "DEPOSIT_PAID" | "FULLY_PAID" | "PAYMENT_REJECTED";

/** The one payment point today (id as stored on orders). Its address is worded in the locales (checkout.pay.cash.*). */
export const PAYMENT_POINT = { id: "BOOK_CENTER_HAY_AL_JAMIAA", name: "Book Center" } as const;

/** The Qi Card wallet deposits are transferred to. */
export const QI_CARD_WALLET = "5137641238";

/** A typed fallback reference: "pay 7k3m9q" → "PAY-7K3M9Q" (as typed so far; the server decides if it exists). */
export const formatPaymentReference = (raw: string) => {
  const body = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^PAY/, "").slice(0, 6);
  return body ? `PAY-${body}` : "";
};

/** Transfer screenshots: images only, up to RECEIPT_MAX_BYTES. */
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const RECEIPT_MAX_BYTES = 6 * 1024 * 1024;
