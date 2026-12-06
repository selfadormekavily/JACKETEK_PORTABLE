import type { JacketConfig, PlacementId } from "@/features/configurator/model/types";

/**
 * Pricing — the single place prices come from. The website (configurator,
 * cart, checkout, group page) and the server (order and group-quote
 * validation, via src/features/production/server.ts) all price from here;
 * the server never trusts a client-sent amount.
 *
 * Amounts are whole Iraqi dinars (IQD has no minor unit in use).
 */

/** One jacket ordered on its own (or in a group below GROUP_MINIMUM). */
export const INDIVIDUAL_BASE_PRICE_IQD = 100000;
/** One jacket in a group order of GROUP_MINIMUM jackets or more. */
export const GROUP_BASE_PRICE_IQD = 85000;
/** Jackets a group needs for GROUP_BASE_PRICE_IQD. */
export const GROUP_MINIMUM = 8;
/** Delivery, charged once per completed order. */
export const DELIVERY_FEE_IQD = 5000;
/** Share of the order total paid up front as a deposit. */
export const DEPOSIT_RATE = 0.5;

// Embroidery placement surcharges: charged once per USED zone (a zone that
// holds customer text or artwork), whatever the artwork's layers or colours.
export const LEFT_SLEEVE_UPPER_SURCHARGE = 0;
export const LEFT_SLEEVE_MIDDLE_SURCHARGE = 10000;
export const LEFT_SLEEVE_LOWER_SURCHARGE = 10000;
export const RIGHT_SLEEVE_UPPER_SURCHARGE = 0;
export const RIGHT_SLEEVE_MIDDLE_SURCHARGE = 0;
export const RIGHT_SLEEVE_LOWER_SURCHARGE = 10000;

/** Surcharge per embroidery zone (IQD). Chest and back zones are included in the base price. */
export const EMBROIDERY_SURCHARGES: Readonly<Record<PlacementId, number>> = {
  leftChest: 0,
  rightChest: 0,
  mainBack: 0,
  backQuote: 0,
  leftSleeveUpper: LEFT_SLEEVE_UPPER_SURCHARGE,
  leftSleeveMiddle: LEFT_SLEEVE_MIDDLE_SURCHARGE,
  leftSleeveLower: LEFT_SLEEVE_LOWER_SURCHARGE,
  rightSleeveUpper: RIGHT_SLEEVE_UPPER_SURCHARGE,
  rightSleeveMiddle: RIGHT_SLEEVE_MIDDLE_SURCHARGE,
  rightSleeveLower: RIGHT_SLEEVE_LOWER_SURCHARGE,
};

/** A zone's surcharge (0 for zones without one, and for legacy zones). */
export const zoneSurcharge = (placement: string): number =>
  Object.prototype.hasOwnProperty.call(EMBROIDERY_SURCHARGES, placement) ? EMBROIDERY_SURCHARGES[placement as PlacementId] : 0;

export const PRICING = {
  /** ISO 4217 code stored with every order. */
  currency: "IQD",
  /** Base price of one jacket ordered individually. */
  jacketPrice: INDIVIDUAL_BASE_PRICE_IQD as number | null,
  /** Base price of one jacket in a qualifying group. */
  groupJacketPrice: GROUP_BASE_PRICE_IQD,
  groupMinimum: GROUP_MINIMUM,
  /** Flat delivery fee per order (DELIVERY_FEE_IQD). */
  deliveryFee: DELIVERY_FEE_IQD as number | null,
};

/** Order amounts once delivery and the deposit are applied (whole IQD). */
export type OrderAmounts = {
  /** Jackets: base prices + paid embroidery zones. */
  subtotal: number;
  /** DELIVERY_FEE_IQD, once per order. */
  delivery: number;
  /** subtotal + delivery: the order's value. */
  total: number;
  /** The deposit to pay now (DEPOSIT_RATE of the total, rounded up to a whole dinar). */
  deposit: number;
  /** total - deposit: paid on delivery. */
  remaining: number;
};

/**
 * THE order-amount rule (client display and server order record alike):
 * subtotal + one delivery fee = total; the deposit is half of it, rounded
 * up to a whole dinar, and the rest is due later.
 */
export function orderAmounts(subtotal: number): OrderAmounts {
  const sub = Math.round(subtotal);
  const delivery = DELIVERY_FEE_IQD;
  const total = sub + delivery;
  const deposit = Math.ceil(total * DEPOSIT_RATE);
  return { subtotal: sub, delivery, total, deposit, remaining: total - deposit };
}

export type PriceBasis = "individual" | "group";

/** One paid line of a jacket's price: a used embroidery zone with a surcharge. */
export type SurchargeLine = { placement: PlacementId; amount: number };

export type JacketPrice = {
  basis: PriceBasis;
  /** The base price the basis gives. */
  base: number;
  /** Used zones that carry a surcharge (> 0), each once, in zone order. */
  surcharges: SurchargeLine[];
  /** base + surcharges: the price of one jacket. */
  unitPrice: number;
};

type EmbroideryLike = Pick<JacketConfig["embroidery"][number], "kind" | "text" | "image" | "placement">;

/** Does this element actually stitch anything (text with letters, or an image)? */
const used = (e: EmbroideryLike | null | undefined) =>
  !!e && typeof e === "object" && (e.kind === "text" ? typeof e.text === "string" && e.text.trim() !== "" : !!e.image);

/**
 * The surcharged zones a design uses: each zone counted ONCE however many
 * elements, layers or colours it holds; empty text / missing images and
 * free zones add nothing.
 */
export function embroiderySurcharges(config: Pick<JacketConfig, "embroidery"> | null | undefined): SurchargeLine[] {
  const zones = new Set<string>();
  for (const e of Array.isArray(config?.embroidery) ? config.embroidery : []) if (used(e)) zones.add(e.placement);
  return (Object.keys(EMBROIDERY_SURCHARGES) as PlacementId[])
    .filter((z) => zones.has(z) && EMBROIDERY_SURCHARGES[z] > 0)
    .map((placement) => ({ placement, amount: EMBROIDERY_SURCHARGES[placement] }));
}

/** The price of one jacket of this design, individually or as a qualifying group member. */
export function priceJacket(config: Pick<JacketConfig, "embroidery"> | null | undefined, basis: PriceBasis = "individual"): JacketPrice {
  const base = basis === "group" ? GROUP_BASE_PRICE_IQD : INDIVIDUAL_BASE_PRICE_IQD;
  const surcharges = embroiderySurcharges(config);
  return { basis, base, surcharges, unitPrice: base + surcharges.reduce((s, l) => s + l.amount, 0) };
}

/** Does a group with this many jackets get the group price? */
export const qualifiesForGroupPrice = (jackets: number) => jackets >= GROUP_MINIMUM;

/** "100,000": Western digits, thousands separated (both languages). */
export const formatIqd = (amount: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(amount));

/** "100,000 IQD" (English) or "100,000 د.ع" (Arabic). */
export function formatAmount(amount: number, lang: "en" | "ar" = "en"): string {
  return lang === "ar" ? `${formatIqd(amount)} د.ع` : `${formatIqd(amount)} IQD`;
}

/**
 * "100,000 IQD", or the not-yet-set wording, in English (admin). Customer
 * pages show prices through <Price> (components/ui), which localizes the
 * wording and isolates the digits as left-to-right.
 */
export function formatPrice(amount: number | null): string {
  if (amount === null) return "To be confirmed";
  return formatAmount(amount);
}

/** Sum that stays unknown if any part is unknown. */
export function sumKnown(values: (number | null)[]): number | null {
  let total = 0;
  for (const v of values) {
    if (v === null) return null;
    total += v;
  }
  return Math.round(total);
}
