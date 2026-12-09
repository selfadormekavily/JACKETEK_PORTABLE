import { createContext, useContext } from "react";
import type { MeasureId, MeasureUnit } from "./measurements";

/**
 * View state shared by the size chart (panel) and the measurement guides on the 3D jacket (stage).
 * UI only: never saved with the design, never changes the chosen size.
 */
export type MeasureView = {
  /** The guides are drawn on the jacket (on by default on each visit to Review; "Hide measurements" turns them off). */
  active: boolean;
  /** One measurement picked (others fade); null = show all. */
  focus: MeasureId | null;
  /** Row / guide under the pointer or keyboard focus. */
  hover: MeasureId | null;
  unit: MeasureUnit;
  setActive: (on: boolean) => void;
  setFocus: (id: MeasureId | null) => void;
  setHover: (id: MeasureId | null) => void;
  setUnit: (u: MeasureUnit) => void;
};

export const MeasureViewContext = createContext<MeasureView | null>(null);

/** Outside a provider (e.g. a lone size chart): inert, cm. */
const INERT: MeasureView = {
  active: false,
  focus: null,
  hover: null,
  unit: "cm",
  setActive: () => {},
  setFocus: () => {},
  setHover: () => {},
  setUnit: () => {},
};

export const useMeasureView = () => useContext(MeasureViewContext) ?? INERT;
