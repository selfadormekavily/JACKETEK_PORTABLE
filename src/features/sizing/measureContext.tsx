import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { MeasureId, MeasureUnit } from "./measurements";
import { MeasureViewContext, type MeasureView } from "./measureView";

/** Provides the measurement view state (measureView.ts): the size chart and the 3D guides share it. */
export function MeasureViewProvider({ children }: { children: ReactNode }) {
  const [active, setActiveState] = useState(false);
  const [focus, setFocus] = useState<MeasureId | null>(null);
  const [hover, setHover] = useState<MeasureId | null>(null);
  const [unit, setUnit] = useState<MeasureUnit>("cm");
  // stable, so effects that call it (e.g. entering Review) don't re-run on every view change
  const setActive = useCallback((on: boolean) => {
    setActiveState(on);
    if (!on) setFocus(null);
  }, []);
  const value = useMemo<MeasureView>(
    () => ({
      active,
      focus,
      hover,
      unit,
      setActive,
      setFocus,
      setHover,
      setUnit,
    }),
    [active, focus, hover, unit, setActive]
  );
  return <MeasureViewContext.Provider value={value}>{children}</MeasureViewContext.Provider>;
}

