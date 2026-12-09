/**
 * The four customer-facing measurements (size chart rows A–D and the guides drawn on the 3D jacket).
 *
 * Each letter is ONE canonical point of measure of the sizing registry
 * (garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/size-system.json → garmentDefinitions):
 *
 *   A  chestCircumference  B01-C  full round of the closed jacket, 2.54 cm below the underarm (= 2 × flat width)
 *   B  acrossShoulder      B09    straight, shoulder point to shoulder point
 *   C  hpsLength           B07    high point of the shoulder (neck side), vertically down to the finished waistband edge
 *   D  sleeveLength        S02-E  shoulder point, along the sleeve, to the finished cuff edge
 *
 * Values are read from sizeSystem.generated.json (written from that registry) — never typed here.
 * scripts/sizing/sizing.test.mjs checks this mapping against the registry.
 */
import { SIZE_SYSTEM, toInches, type SizeCode } from "./recommend";

export type MeasureId = "A" | "B" | "C" | "D";
export type MeasureUnit = "cm" | "in";
type ChartKey = keyof (typeof SIZE_SYSTEM.chart)["M"];

export const MEASUREMENTS = [
  { id: "A", key: "chestCircumference", pom: "B01-C", label: "chest", hint: "chestHint", view: "front" },
  { id: "B", key: "acrossShoulder", pom: "B09", label: "shoulder", hint: "shoulderHint", view: "front" },
  { id: "C", key: "hpsLength", pom: "B07", label: "length", hint: "lengthHint", view: "front" },
  { id: "D", key: "sleeveLength", pom: "S02-E", label: "sleeve", hint: "sleeveHint", view: "threeQuarter" },
] as const satisfies readonly { id: MeasureId; key: ChartKey; pom: string; label: string; hint: string; view: "front" | "threeQuarter" }[];

export type Measurement = (typeof MEASUREMENTS)[number];

/** The registry value (cm) of one measurement for one size. */
export const measurementCm = (size: SizeCode, m: Measurement): number => SIZE_SYSTEM.chart[size][m.key];

/** Customer display: cm to the nearest 0.5 (chart tolerance ±1–2 cm), inches to 0.1. */
export function formatMeasure(cm: number, unit: MeasureUnit): string {
  if (unit === "in") return toInches(cm).toFixed(1);
  const half = Math.round(cm * 2) / 2;
  return Number.isInteger(half) ? String(half) : half.toFixed(1);
}
