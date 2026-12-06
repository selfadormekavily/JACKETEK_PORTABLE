/**
 * Payment — the deposit model shared by checkout, the confirmation page,
 * the admin and the server (src/features/production/server.ts).
 *
 * Every order is paid 50 % up front (DEPOSIT_RATE, see pricing.ts
 * orderAmounts) by one of two methods:
 *   CASH_PAYMENT_POINT  cash at a payment point (Book Center). The cashier
 *                       hands over a one-time code (123-456-789); the server
 *                       redeems it and the deposit is confirmed at once.
 *   QI_CARD_TRANSFER    a transfer to the Qi Card wallet; the customer uploads
 *                       a screenshot, and the deposit stays PENDING until an
 *                       admin approves it.
 * Valid codes never reach this code or the browser: the server keeps only
 * keyed hashes of them (server/payments.mjs).
 */

export const PAYMENT_METHODS = ["CASH_PAYMENT_POINT", "QI_CARD_TRANSFER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Where a deposit stands. Orders placed before deposits keep their old status ("due-on-delivery"). */
export type PaymentStatus = "UNPAID" | "DEPOSIT_PENDING" | "DEPOSIT_PAID" | "FULLY_PAID" | "PAYMENT_REJECTED";

/** The one payment point today. Its address is worded in the locales (checkout.pay.cash.*). */
export const PAYMENT_POINT = { id: "book-center", name: "Book Center" } as const;

/** The Qi Card wallet deposits are transferred to. */
export const QI_CARD_WALLET = "5137641238";

/** A cash code: exactly 9 digits, shown 123-456-789. */
export const CASH_CODE_DIGITS = 9;

/** Digits of what was typed, at most 9 (anything else dropped). */
export const cashCodeDigits = (raw: string) => raw.replace(/\D/g, "").slice(0, CASH_CODE_DIGITS);

/** Formats as typed: "1234" → "123-4", "123456789" → "123-456-789". */
export const formatCashCode = (raw: string) => {
  const d = cashCodeDigits(raw);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join("-");
};

export const isCompleteCashCode = (raw: string) => cashCodeDigits(raw).length === CASH_CODE_DIGITS && /^[\d\s-]+$/.test(raw.trim());

/** Transfer screenshots: images only, up to RECEIPT_MAX_BYTES. */
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const RECEIPT_MAX_BYTES = 6 * 1024 * 1024;
