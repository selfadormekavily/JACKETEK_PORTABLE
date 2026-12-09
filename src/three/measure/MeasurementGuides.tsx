import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import type { MeasureId } from "@/features/sizing/measurements";
import { MEASURE_GUIDES, type P3 } from "./measurementAnchors";

/**
 * Measurement guides on the 3D jacket: UI only (never part of the garment, its materials or its
 * textures). Two halves:
 *  - <MeasureProjector> sits in the scene, in the jacket's normalised space, and on every rendered
 *    frame projects the anchors (measurementAnchors.ts) to screen pixels;
 *  - <MeasureOverlay> is plain SVG + HTML over the canvas; the projector writes the positions into
 *    it directly (no React render per frame). The canvas renders on demand, so nothing runs while
 *    the jacket is still.
 * The guides are drawn for the front; turned away from it (back, side) they fade out.
 */
type XY = [number, number];
export type ProjectedGuide = { line: XY[]; extensions: [XY, XY][]; label: XY };
export type ProjectedFrame = { guides: Record<MeasureId, ProjectedGuide>; fade: number };
export type MeasureSink = MutableRefObject<((frame: ProjectedFrame) => void) | null>;

const IDS = Object.keys(MEASURE_GUIDES) as MeasureId[];
/** Model yaw (radians off the front) where the guides start / finish fading out. */
const FADE_FROM = 0.8;
const FADE_TO = 1.2;

export function MeasureProjector({ sink, ease }: { sink: MeasureSink; ease: number }) {
  const group = useRef<Group>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const v = useRef(new Vector3());
  // first frame as soon as the guides are switched on (the canvas may be at rest)
  useEffect(() => invalidate(), [invalidate]);

  useFrame(() => {
    const g = group.current;
    if (!g || !sink.current) return;
    g.updateWorldMatrix(true, false);
    const at = (p: P3): XY => {
      v.current.set(p[0], p[1], p[2]);
      g.localToWorld(v.current);
      v.current.project(camera);
      return [((v.current.x + 1) / 2) * size.width, ((1 - v.current.y) / 2) * size.height];
    };
    const guides = {} as Record<MeasureId, ProjectedGuide>;
    for (const id of IDS) {
      const d = MEASURE_GUIDES[id];
      guides[id] = { line: d.line.map(at), extensions: d.extensions.map(([a, b]) => [at(a), at(b)] as [XY, XY]), label: at(d.label) };
    }
    // the product group turns the jacket (ProductControls): how far from the front is it?
    let yaw = (g.parent?.rotation.y ?? 0) % (Math.PI * 2);
    if (yaw > Math.PI) yaw -= Math.PI * 2;
    if (yaw < -Math.PI) yaw += Math.PI * 2;
    const fade = Math.max(0, Math.min(1, (FADE_TO - Math.abs(yaw)) / (FADE_TO - FADE_FROM)));
    sink.current({ guides, fade });
  });

  return <group ref={group} scale={[ease, 1, ease]} />;
}

export type MeasureLabel = { id: MeasureId; letter: string; name: string; value: string; note?: string };

type OverlayProps = {
  sink: MeasureSink;
  labels: MeasureLabel[];
  /** The picked / hovered measurement (others fade); null = all equal. */
  emphasis: MeasureId | null;
  onPick: (id: MeasureId) => void;
  onHover: (id: MeasureId | null) => void;
  /** Called when the jacket is turned too far from the front for the guides to read. */
  onAway?: (away: boolean) => void;
  ariaLabel: string;
  /** A band at the top of the viewer that UI floats over (the phone step map), px. */
  safeTop?: number;
};

const TICK = 5;
/** Label gap from its anchor, and the least distance from the viewer's edges (px). */
const GAP = 8;
const EDGE = 6;
const path = (pts: XY[]) => (pts.length ? `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" L")}` : "");
function ticks(pts: XY[]): string {
  if (pts.length < 2) return "";
  const tick = (p: XY, q: XY) => {
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const n = Math.hypot(dx, dy) || 1;
    const nx = (-dy / n) * TICK, ny = (dx / n) * TICK;
    return `M${(p[0] - nx).toFixed(1)} ${(p[1] - ny).toFixed(1)} L${(p[0] + nx).toFixed(1)} ${(p[1] + ny).toFixed(1)}`;
  };
  return `${tick(pts[0], pts[1])} ${tick(pts[pts.length - 1], pts[pts.length - 2])}`;
}

export function MeasureOverlay({ sink, labels, emphasis, onPick, onHover, onAway, ariaLabel, safeTop: safeTopPx = 0 }: OverlayProps) {
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<Record<string, SVGPathElement | null>>({});
  const tags = useRef<Record<string, HTMLButtonElement | null>>({});
  const away = useRef(false);
  const awayCb = useRef(onAway);
  awayCb.current = onAway;
  const safeTop = useRef(0);
  safeTop.current = safeTopPx;

  useLayoutEffect(() => {
    sink.current = ({ guides, fade }) => {
      if (root.current) {
        root.current.style.opacity = String(fade);
        root.current.style.pointerEvents = fade > 0.5 ? "" : "none";
      }
      const isAway = fade < 0.999;
      if (isAway !== away.current) {
        away.current = isAway;
        awayCb.current?.(isAway);
      }
      for (const id of IDS) {
        const g = guides[id];
        const d = path(g.line);
        const ext = g.extensions.map((e) => path(e)).join(" ");
        const t = ticks(g.line);
        for (const [k, val] of [["halo", d], ["line", d], ["tick", t], ["tickHalo", t], ["ext", ext]] as const) svg.current[`${id}-${k}`]?.setAttribute("d", val);
        const tag = tags.current[id];
        const box = root.current;
        if (tag && box) {
          // place the label on its side of the anchor, then keep it inside the viewer (narrow phones):
          // a label above its line that would run under the top band flips below the line
          const w = tag.offsetWidth, h = tag.offsetHeight, W = box.clientWidth, H = box.clientHeight;
          const [ax, ay] = g.label;
          const s = MEASURE_GUIDES[id].labelSide;
          let x = s === "right" ? ax + GAP : s === "left" ? ax - w - GAP : ax - w / 2;
          let y = s === "above" ? ay - h - GAP : ay - h / 2;
          if (s === "above" && y < safeTop.current) y = ay + GAP;
          x = Math.min(Math.max(x, EDGE), W - w - EDGE);
          y = Math.min(Math.max(y, EDGE), H - h - EDGE);
          tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
      }
    };
    return () => {
      sink.current = null;
    };
  }, [sink]);

  return (
    <div
      ref={root}
      className="pointer-events-none absolute inset-0 z-[1] transition-opacity duration-300"
      role="group"
      aria-label={ariaLabel}
      data-testid="measure-overlay"
      dir="ltr"
    >
      <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        {labels.map(({ id }) => {
          const state = emphasis === null ? "all" : emphasis === id ? "on" : "dim";
          return (
            <g
              key={id}
              data-guide={id}
              data-state={state}
              className="transition-opacity duration-300"
              style={{ opacity: state === "dim" ? 0.22 : 1 }}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path ref={(el) => void (svg.current[`${id}-ext`] = el)} stroke="rgb(var(--t-link) / .75)" strokeWidth={1} strokeDasharray="3 3" />
              <path ref={(el) => void (svg.current[`${id}-halo`] = el)} stroke="rgb(var(--brand-cream-raised) / .85)" strokeWidth={state === "on" ? 5 : 4} />
              <path ref={(el) => void (svg.current[`${id}-tickHalo`] = el)} stroke="rgb(var(--brand-cream-raised) / .85)" strokeWidth={4} />
              <path ref={(el) => void (svg.current[`${id}-line`] = el)} stroke="rgb(var(--t-link))" strokeWidth={state === "on" ? 2 : 1.4} />
              <path ref={(el) => void (svg.current[`${id}-tick`] = el)} stroke="rgb(var(--t-link))" strokeWidth={1.4} />
            </g>
          );
        })}
      </svg>
      {labels.map((l) => {
        const state = emphasis === null ? "all" : emphasis === l.id ? "on" : "dim";
        return (
          <button
            key={l.id}
            ref={(el) => void (tags.current[l.id] = el)}
            type="button"
            data-testid={`measure-tag-${l.id}`}
            data-state={state}
            aria-pressed={emphasis === l.id}
            aria-label={`${l.letter} — ${l.name} — ${l.value}${l.note ? ` (${l.note})` : ""}`}
            onClick={() => onPick(l.id)}
            onPointerEnter={() => onHover(l.id)}
            onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(l.id)}
            onBlur={() => onHover(null)}
            className={`pointer-events-auto absolute left-0 top-0 flex items-center gap-[6px] whitespace-nowrap rounded-full border py-[3px] pe-[10px] ps-[3px] text-[11px] leading-none shadow-[0_2px_10px_rgb(var(--brand-navy-deep)/.14)] backdrop-blur-[2px] transition-[opacity,background-color,border-color] duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--t-link))] ${
              state === "on"
                ? "border-[rgb(var(--t-link))] bg-jk-raised text-jk-ink"
                : "border-[rgb(var(--t-head)/.16)] bg-jk-raised/90 text-jk-ink"
            } ${state === "dim" ? "opacity-40" : "opacity-100"}`}
          >
            <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[rgb(var(--t-link))] text-[10px] font-bold text-white">
              {l.letter}
            </span>
            {state === "on" && <span className="text-jk-muted">{l.name}</span>}
            <span className="font-semibold tabular-nums">{l.value}</span>
            {l.note && <span className="text-[10px] text-jk-muted">{l.note}</span>}
          </button>
        );
      })}
    </div>
  );
}
