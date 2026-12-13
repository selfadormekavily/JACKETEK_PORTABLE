/**
 * The numbers the public pages state, read from the code that charges them, never typed in copy:
 * pricing (features/cart/pricing.ts), the size system (R2-CHG07, features/sizing) and the
 * configurator catalog. Change a price or a size there and every page, description and
 * structured-data block follows on the next build.
 */
import { DELIVERY_FEE_IQD, DEPOSIT_RATE, EMBROIDERY_SURCHARGES, formatIqd, GROUP_BASE_PRICE_IQD, GROUP_MINIMUM, INDIVIDUAL_BASE_PRICE_IQD } from "@/features/cart/pricing";
import { BUTTON_FINISHES, JACKET_COLOURS } from "@/features/configurator/model/catalog";
import { SIZE_SYSTEM } from "@/features/sizing/recommend";
import { CLASS_YEAR } from "@/seo/site";

const surcharges = Object.values(EMBROIDERY_SURCHARGES).filter((v) => v > 0);

export const FACTS = {
  individualPrice: INDIVIDUAL_BASE_PRICE_IQD,
  groupPrice: GROUP_BASE_PRICE_IQD,
  groupMinimum: GROUP_MINIMUM,
  deliveryFee: DELIVERY_FEE_IQD,
  depositPercent: Math.round(DEPOSIT_RATE * 100),
  /** The extra charge of the paid embroidery positions (one value today), or null if none. */
  sleeveSurcharge: surcharges.length ? Math.max(...surcharges) : null,
  paidZones: surcharges.length,
  zones: Object.keys(EMBROIDERY_SURCHARGES).length,
  colourIds: JACKET_COLOURS.map((c) => c.id),
  colourCount: JACKET_COLOURS.length,
  snapFinishIds: BUTTON_FINISHES.map((b) => b.id),
  sizes: SIZE_SYSTEM.sizes as readonly string[],
  sizeRevision: SIZE_SYSTEM.masterRevision as string,
  classYear: CLASS_YEAR,
} as const;

/** {placeholder} values for copy. Numbers keep Western digits in both languages, like the rest of the site. */
export const PLACEHOLDERS: Record<string, string> = {
  individual: formatIqd(FACTS.individualPrice),
  group: formatIqd(FACTS.groupPrice),
  groupMin: String(FACTS.groupMinimum),
  delivery: formatIqd(FACTS.deliveryFee),
  deposit: String(FACTS.depositPercent),
  surcharge: FACTS.sleeveSurcharge ? formatIqd(FACTS.sleeveSurcharge) : "0",
  zones: String(FACTS.zones),
  colours: String(FACTS.colourCount),
  year: String(FACTS.classYear),
  sizes: FACTS.sizes.join(" · "),
  firstSize: FACTS.sizes[0],
  lastSize: FACTS.sizes[FACTS.sizes.length - 1],
};

export const fill = (text: string) => text.replace(/\{(\w+)\}/g, (m, k: string) => PLACEHOLDERS[k] ?? m);
