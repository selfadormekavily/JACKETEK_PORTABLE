import {
  embroiderySurcharges,
  GROUP_BASE_PRICE_IQD,
  GROUP_MINIMUM,
  INDIVIDUAL_BASE_PRICE_IQD,
  PRICING,
  type SurchargeLine,
} from "./pricing";
import type { JacketConfig } from "@/features/configurator/model/types";

/**
 * Group order pricing — a quote for a whole group, computed ONLY by the
 * server (server/groups.mjs, through src/features/production/server.ts).
 * The website shows the server's quote; it never prices a group itself.
 *
 * The rule: every jacket's base is GROUP_BASE_PRICE_IQD (85,000) once the
 * group holds GROUP_MINIMUM (8) jackets or more, else the individual base
 * (100,000). Each jacket then adds its own embroidery-zone surcharges
 * (pricing.ts: once per used surcharged zone).
 *
 * Basis: the threshold counts JACKETS actually in the group — the sum of
 * every ACTIVE item's quantity from ACTIVE members (withdrawn jackets,
 * members who left or were removed, and invited people who added nothing
 * never count). Pending invites are not jackets.
 *
 * Delivery isn't part of a group quote: how a group is delivered (one
 * address or one per member) is decided at checkout.
 */
export type GroupDiscountBasis = "jackets" | "members";

export type GroupPricingRules = {
  /** Bumped whenever the rule changes: a frozen quote with an older version must be re-quoted. */
  version: number;
  basis: GroupDiscountBasis;
  /** Units of `basis` from which the group base applies. */
  minimum: number;
  groupBase: number;
  individualBase: number;
};

export const GROUP_PRICING: GroupPricingRules = {
  version: 2,
  basis: "jackets",
  minimum: GROUP_MINIMUM,
  groupBase: GROUP_BASE_PRICE_IQD,
  individualBase: INDIVIDUAL_BASE_PRICE_IQD,
};

/** One active item, as the server counts it (its design, to price its embroidery). */
export type GroupQuoteLine = { itemId: string; memberId: string; quantity: number; config?: Pick<JacketConfig, "embroidery"> | null };

export type GroupQuote = {
  currency: string;
  rulesVersion: number;
  basis: GroupDiscountBasis;
  totalJackets: number;
  /** Members with at least one active jacket. */
  contributingMembers: number;
  /** The group reaches the minimum: every jacket is on the group base. */
  qualifies: boolean;
  minimum: number;
  /** Jackets still needed for the group price (0 once it qualifies). */
  jacketsToGroupPrice: number;
  /** The base price applied to every jacket (group or individual). */
  unitPrice: number;
  groupBase: number;
  individualBase: number;
  /** Sum of every jacket at its base + surcharges. */
  subtotal: number;
  /** Kept for the quote's shape: no percentage discounts exist. */
  discountRate: 0;
  /** What the group saves against the individual base (0 below the minimum). */
  discountAmount: number;
  total: number;
  lines: { itemId: string; memberId: string; quantity: number; unitPrice: number; surcharges: SurchargeLine[]; lineTotal: number }[];
  /** Each member's share — what that member pays if members pay individually. */
  members: { memberId: string; jackets: number; subtotal: number; discountAmount: number; total: number }[];
};

export function quoteGroup(
  lines: readonly GroupQuoteLine[],
  rules: GroupPricingRules = GROUP_PRICING,
  currency: string = PRICING.currency
): GroupQuote {
  const totalJackets = lines.reduce((n, l) => n + l.quantity, 0);
  const byMember = new Map<string, { jackets: number; subtotal: number; saved: number }>();
  for (const l of lines) {
    const m = byMember.get(l.memberId) ?? { jackets: 0, subtotal: 0, saved: 0 };
    m.jackets += l.quantity;
    byMember.set(l.memberId, m);
  }
  const contributingMembers = [...byMember.values()].filter((m) => m.jackets > 0).length;
  const count = rules.basis === "members" ? contributingMembers : totalJackets;
  const qualifies = count >= rules.minimum;
  const unitPrice = qualifies ? rules.groupBase : rules.individualBase;
  const saving = rules.individualBase - unitPrice;

  const priced = lines.map((l) => {
    const surcharges = embroiderySurcharges(l.config);
    const each = unitPrice + surcharges.reduce((s, x) => s + x.amount, 0);
    const lineTotal = each * l.quantity;
    const m = byMember.get(l.memberId)!;
    m.subtotal += lineTotal;
    m.saved += saving * l.quantity;
    return { itemId: l.itemId, memberId: l.memberId, quantity: l.quantity, unitPrice: each, surcharges, lineTotal };
  });
  const subtotal = priced.reduce((s, l) => s + l.lineTotal, 0);

  return {
    currency,
    rulesVersion: rules.version,
    basis: rules.basis,
    totalJackets,
    contributingMembers,
    qualifies,
    minimum: rules.minimum,
    jacketsToGroupPrice: Math.max(0, rules.minimum - count),
    unitPrice,
    groupBase: rules.groupBase,
    individualBase: rules.individualBase,
    subtotal,
    discountRate: 0,
    discountAmount: saving * totalJackets,
    total: subtotal,
    lines: priced,
    members: [...byMember.entries()].map(([memberId, m]) => ({
      memberId,
      jackets: m.jackets,
      subtotal: m.subtotal,
      discountAmount: m.saved,
      total: m.subtotal,
    })),
  };
}
