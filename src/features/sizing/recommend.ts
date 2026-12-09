/**
 * "Find your size" — size suggestion for the JACKETEK varsity jacket (graded set S / M / L / XL).
 *
 * Pure and deterministic: every number comes from sizeSystem.generated.json, written by
 * scripts/jacketek-grading/build_size_system.py from the sizing registry
 * (garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/size-system.json).
 *
 * Method (no BMI table, no age or gender question):
 *  1. Body chest. A measured chest is used as given (uncertainty ±2 cm: tape position, breathing).
 *     Otherwise it is ESTIMATED from height and weight with a power law fitted on the ANSUR II
 *     anthropometric survey (chest = e^a · W^b · H^c; hold-out error SD 3.2 cm, used here as 4 cm).
 *  2. Ease = garment chest − body chest. Each fit preference has an ideal ease (regular 20 cm,
 *     roomier 25 cm) and an acceptable band. Treating the body chest as normally distributed around
 *     the estimate, every size gets the probability that it is the size whose ease is closest to the
 *     ideal. The most probable size is suggested; a neighbour with ≥ 25 % is shown as the alternative
 *     ("between sizes").
 *  3. Sleeve check. Expected centre-back-to-wrist reach grows with height (ANSUR II slope 0.45 cm/cm);
 *     the suggested size's centre-back-to-cuff is compared with it. A clearly short / long sleeve is
 *     reported, and the neighbouring size is offered when its chest ease is still acceptable.
 *  4. Outside the set (the body is smaller than S or larger than XL at an acceptable ease) the nearest
 *     size is named with an explicit warning — never a silent guess.
 *
 * It is a suggestion from population statistics, not a measurement of the person: the result screen
 * always asks the customer to check the size chart and to choose the size themselves.
 */
import SYSTEM from "./sizeSystem.generated.json";

export type SizeCode = "S" | "M" | "L" | "XL";
export type FitPreference = "regular" | "roomy";
export type SizingInput = { heightCm: number | null; weightKg: number | null; chestCm?: number | null; fit: FitPreference };
export type InputError = "heightRequired" | "heightRange" | "weightRequired" | "weightRange" | "chestRange";
export type SleeveFit = "good" | "slightlyShort" | "slightlyLong" | "short" | "long";
export type SizeSuggestion = {
  ok: true;
  size: SizeCode;
  /** second size worth trying on / comparing, with the reason */
  alternative: SizeCode | null;
  alternativeReason: "betweenSizes" | "sleeveShort" | "sleeveLong" | null;
  /** "clear" = one size well inside its band; "between" = the body sits near a size boundary */
  certainty: "clear" | "between";
  basis: "heightWeight" | "measuredChest";
  /** body chest used (cm) and its likely range (± 1 SD) */
  bodyChestCm: number;
  bodyChestRangeCm: [number, number];
  /** garment chest of the suggested size and the resulting ease (cm) */
  garmentChestCm: number;
  easeCm: number;
  sleeve: SleeveFit;
  /** body outside the graded set at an acceptable ease */
  outOfRange: null | "belowRange" | "aboveRange";
  /** probability per size of being the closest-to-ideal size (internal; not shown as an accuracy claim) */
  shares: Record<SizeCode, number>;
};
export type SizingResult = SizeSuggestion | { ok: false; errors: InputError[] };

export const SIZE_CODES = SYSTEM.sizes as SizeCode[];
export const SIZE_SYSTEM = SYSTEM;
const M = SYSTEM.model;

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7). */
export function phi(z: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

const inRange = (v: number, [lo, hi]: number[]) => Number.isFinite(v) && v >= lo && v <= hi;

export function validateInput(input: SizingInput): InputError[] {
  const e: InputError[] = [];
  const R = M.inputRange;
  if (input.heightCm === null || input.heightCm === undefined || Number.isNaN(input.heightCm)) e.push("heightRequired");
  else if (!inRange(input.heightCm, R.heightCm)) e.push("heightRange");
  if (input.weightKg === null || input.weightKg === undefined || Number.isNaN(input.weightKg)) e.push("weightRequired");
  else if (!inRange(input.weightKg, R.weightKg)) e.push("weightRange");
  if (input.chestCm !== null && input.chestCm !== undefined && !inRange(input.chestCm, R.chestCm)) e.push("chestRange");
  return e;
}

/** ANSUR II power-law estimate of the body chest circumference (cm) from height (cm) and weight (kg). */
export function estimateChestCm(heightCm: number, weightKg: number): number {
  return Math.exp(M.chest.a) * weightKg ** M.chest.b * heightCm ** M.chest.c;
}

const garmentChest = (s: SizeCode) => SYSTEM.chart[s].chestCircumference;

/** Sleeve of size `s` vs. the reach expected for this height: + = sleeve longer than needed (cm). */
export function sleeveDeltaCm(s: SizeCode, heightCm: number): number {
  const need = M.cbToCuff.M + M.reachSlope * (heightCm - M.baseFitHeightCm);
  return M.cbToCuff[s] - need;
}

function sleeveFit(d: number): SleeveFit {
  const T = M.sleeveReachToleranceCm;
  if (Math.abs(d) <= T.good) return "good";
  if (Math.abs(d) <= T.acceptable) return d < 0 ? "slightlyShort" : "slightlyLong";
  return d < 0 ? "short" : "long";
}

export function recommendSize(input: SizingInput): SizingResult {
  const errors = validateInput(input);
  if (errors.length) return { ok: false, errors };
  const H = input.heightCm as number, W = input.weightKg as number;
  const measured = input.chestCm !== null && input.chestCm !== undefined;
  const mu = measured ? (input.chestCm as number) : estimateChestCm(H, W);
  const sd = measured ? M.chestSdCm.measuredChest : M.chestSdCm.heightWeightOnly;
  const prof = M.profiles[input.fit];
  const [easeLo, easeHi] = prof.acceptableEaseCm;

  // body chest for which each size is the closest to the ideal ease: boundaries at the midpoints
  const centre = SIZE_CODES.map((s) => garmentChest(s) - prof.idealEaseCm);
  const shares = {} as Record<SizeCode, number>;
  SIZE_CODES.forEach((s, i) => {
    const lo = i === 0 ? -Infinity : (centre[i - 1] + centre[i]) / 2;
    const hi = i === SIZE_CODES.length - 1 ? Infinity : (centre[i] + centre[i + 1]) / 2;
    shares[s] = phi((hi - mu) / sd) - phi((lo - mu) / sd);
  });
  const ranked = [...SIZE_CODES].sort((a, b) => shares[b] - shares[a]);
  let size = ranked[0];
  const idx = (s: SizeCode) => SIZE_CODES.indexOf(s);

  let outOfRange: SizeSuggestion["outOfRange"] = null;
  if (mu > garmentChest("XL") - easeLo) outOfRange = "aboveRange";
  else if (mu < garmentChest("S") - easeHi) outOfRange = "belowRange";

  let alternative: SizeCode | null = null;
  let alternativeReason: SizeSuggestion["alternativeReason"] = null;
  const second = ranked[1];
  if (!outOfRange && Math.abs(idx(second) - idx(size)) === 1 && shares[second] >= M.alternativeThreshold) {
    alternative = second;
    alternativeReason = "betweenSizes";
  }

  const dSleeve = sleeveDeltaCm(size, H);
  const sleeve = sleeveFit(dSleeve);
  if (!alternative && !outOfRange && (sleeve === "short" || sleeve === "long")) {
    const nb = SIZE_CODES[idx(size) + (sleeve === "short" ? 1 : -1)];
    // offered only if the neighbour's chest ease is still acceptable at the estimated chest
    if (nb && garmentChest(nb) - mu >= easeLo && garmentChest(nb) - mu <= easeHi) {
      alternative = nb;
      alternativeReason = sleeve === "short" ? "sleeveShort" : "sleeveLong";
    }
  }
  if (outOfRange === "aboveRange") size = "XL";
  if (outOfRange === "belowRange") size = "S";

  return {
    ok: true,
    size,
    alternative,
    alternativeReason,
    certainty: alternativeReason === "betweenSizes" || outOfRange ? "between" : "clear",
    basis: measured ? "measuredChest" : "heightWeight",
    bodyChestCm: Math.round(mu * 10) / 10,
    bodyChestRangeCm: [Math.round((mu - sd) * 10) / 10, Math.round((mu + sd) * 10) / 10],
    garmentChestCm: garmentChest(size),
    easeCm: Math.round((garmentChest(size) - mu) * 10) / 10,
    sleeve: sleeveFit(sleeveDeltaCm(size, H)),
    outOfRange,
    shares,
  };
}

/** Latin or Arabic-Indic digits, comma or point decimals → number (null when empty). */
export function parseMeasure(raw: string): number | null {
  const s = raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٫,]/g, ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** cm → inches, 1 decimal (display only; the registry is in cm). */
export const toInches = (cm: number) => Math.round((cm / 2.54) * 10) / 10;
