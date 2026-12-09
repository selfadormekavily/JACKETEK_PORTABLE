import { REFERENCE_LANDMARKS as L } from "@/features/configurator/model/embroideryGeometry";
import type { MeasureId } from "@/features/sizing/measurements";

/**
 * MEASUREMENT GUIDE ANCHORS — where the A–D guides are drawn on the 3D jacket.
 *
 * Coordinate system: the jacket's NORMALISED space (the same as embroidery zones —
 * three/embroidery/surfacePlacement.ts, GltfJacket's fit): metres, centred, cuff bottoms at y = 0,
 * + x = the wearer's LEFT, + z = the FRONT. The guides render in a group with the same fit ease as
 * GltfJacket, so they turn and scale with the garment.
 *
 * Landmarks come from REFERENCE_LANDMARKS (model/embroideryGeometry.ts) where it has them; the rest
 * were measured on public/models/fidelio_varsity_v09.glb (vertex profile, 2026-12-09). They locate
 * the guides on THIS model only: the 3D jacket is a visual representation and is not graded — the
 * numbers shown come from the sizing registry, never from the model.
 *
 * A guide is a polyline (dimension line with end ticks), optional dashed extension lines, and the
 * point its label sits on with the side it opens toward on screen.
 */
export type P3 = readonly [number, number, number];
export type MeasureGuide = {
  /** The dimension line, in order (end ticks are drawn at the first and last point). */
  line: readonly P3[];
  /** Dashed witness lines from the measured garment points to the dimension line. */
  extensions: readonly (readonly [P3, P3])[];
  /** Label anchor and which way the label opens from it on screen. */
  label: P3;
  labelSide: "center" | "left" | "right" | "above";
};

/** Model landmarks (normalised space). */
export const MODEL = {
  /** Finished waistband edge at the centre front (lower edge of the front rib). */
  hemY: 0.038,
  /** Collar top (stand) — the shoulder guide clears it. */
  collarTopY: 0.718,
  /** Neck side of the shoulder at the high point (HPS): x, with y = REFERENCE_LANDMARKS.hpsY. */
  hpsX: 0.075,
  /** Shoulder point (top of the sleeve seam): x, with y = REFERENCE_LANDMARKS.sleeveTopY. */
  shoulderX: 0.236,
  /** Chest guide level (body just below the underarm) and the front's half width there. */
  chestY: 0.405,
  chestHalfWidth: 0.185,
  /** Front surface depth at the chest guide. */
  chestZ: 0.135,
  /** Finished cuff edge (bottom of the cuff rib), outer side of the wearer's left sleeve. */
  cuffEdge: [0.269, 0.004, 0.004] as P3,
} as const;

/** Outer edge of the wearer's left sleeve (+x), shoulder point → cuff edge: [y, x, z]. */
const SLEEVE_OUTER: readonly (readonly [number, number, number])[] = [
  [L.sleeveTopY, MODEL.shoulderX, -0.017],
  [0.56, 0.262, -0.007],
  [0.5, 0.282, 0.008],
  [0.42, 0.291, 0.013],
  [0.34, 0.3, -0.001],
  [0.26, 0.309, -0.002],
  [0.18, 0.309, -0.008],
  [0.11, 0.305, -0.001],
  [0.06, 0.287, 0.008],
  [MODEL.cuffEdge[1], MODEL.cuffEdge[0], MODEL.cuffEdge[2]],
];
/** Front surface depth down the centre-front side (x = −0.04), [y, z]: the length guide lies on the fabric. */
const FRONT_DEPTH: readonly (readonly [number, number])[] = [
  [0.66, 0.035], [0.6, 0.06], [0.5, 0.103], [0.4, 0.125], [0.3, 0.141], [0.2, 0.146], [0.1, 0.127], [MODEL.hemY, 0.123],
];

/** Sleeve guide: 1.6 cm outside the sleeve's outer edge, so it never covers the sleeve artwork. */
const SLEEVE_OFFSET = 0.016;
/** Length guide: just beside the snap placket, on the wearer's right front (clear of the chest patches). */
const LENGTH_X = -0.04;
/** Shoulder guide: above the collar. */
const SHOULDER_LINE_Y = MODEL.collarTopY + 0.026;
const FRONT = 0.012; // lift off the fabric so the guide is never inside the cloth

export const MEASURE_GUIDES: Record<MeasureId, MeasureGuide> = {
  // A — chest: across the front at the chest level, side to side; the value is the FULL ROUND (B01-C).
  A: {
    line: [
      [-MODEL.chestHalfWidth, MODEL.chestY, MODEL.chestZ],
      [MODEL.chestHalfWidth, MODEL.chestY, MODEL.chestZ],
    ],
    extensions: [],
    label: [0, MODEL.chestY, MODEL.chestZ],
    labelSide: "center",
  },
  // B — shoulder point to shoulder point, drawn above the collar with witness lines down to both points.
  B: {
    line: [
      [-MODEL.shoulderX, SHOULDER_LINE_Y, 0],
      [MODEL.shoulderX, SHOULDER_LINE_Y, 0],
    ],
    extensions: [
      [[-MODEL.shoulderX, L.sleeveTopY, -0.017], [-MODEL.shoulderX, SHOULDER_LINE_Y + 0.012, 0]],
      [[MODEL.shoulderX, L.sleeveTopY, -0.017], [MODEL.shoulderX, SHOULDER_LINE_Y + 0.012, 0]],
    ],
    label: [0, SHOULDER_LINE_Y, 0],
    labelSide: "above",
  },
  // C — HPS length: from the high point of the shoulder straight down to the finished waistband edge,
  // following the front surface beside the placket; a witness line carries the HPS level across.
  C: {
    line: FRONT_DEPTH.map(([y, z], i) => [LENGTH_X, i === 0 ? L.hpsY : y, z + FRONT] as P3),
    extensions: [
      [[-MODEL.hpsX, L.hpsY, 0], [LENGTH_X - 0.012, L.hpsY, FRONT_DEPTH[0][1] + FRONT]],
      [[LENGTH_X - 0.03, MODEL.hemY, FRONT_DEPTH[FRONT_DEPTH.length - 1][1] + FRONT], [LENGTH_X + 0.03, MODEL.hemY, FRONT_DEPTH[FRONT_DEPTH.length - 1][1] + FRONT]],
    ],
    label: [LENGTH_X, 0.27, 0.144 + FRONT],
    labelSide: "center",
  },
  // D — sleeve length: from the shoulder point along the outer sleeve to the finished cuff edge.
  D: {
    line: SLEEVE_OUTER.map(([y, x, z], i) => [i === 0 ? x : x + SLEEVE_OFFSET, y, z] as P3),
    extensions: [[MODEL.cuffEdge, [MODEL.cuffEdge[0] + SLEEVE_OFFSET + 0.014, MODEL.cuffEdge[1], MODEL.cuffEdge[2]]]],
    label: [0.309 + SLEEVE_OFFSET, 0.3, 0],
    labelSide: "right",
  },
};
