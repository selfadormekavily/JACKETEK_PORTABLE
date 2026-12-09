import Ltr from "@/i18n/Ltr";
import { useI18n } from "@/i18n/useI18n";
import { useMeasureView } from "./measureView";
import { formatMeasure, MEASUREMENTS, measurementCm } from "./measurements";
import { SIZE_CODES, SIZE_SYSTEM, type SizeCode } from "./recommend";

/**
 * The website size chart. Every number comes from sizeSystem.generated.json — the same sizing registry
 * the production patterns and the Production Tech Packs are built from (no hand-typed table).
 */
/*
 * Where each measurement is taken is shown on the customer's own 3D jacket ("View measurements" on
 * the stage), not on a drawing: the rows and the guides are linked both ways (measureContext).
 */

export default function SizeChart({ selected }: { selected: SizeCode | null }) {
  const { t } = useI18n();
  const { unit, setUnit, active, focus, hover, setActive, setFocus, setHover } = useMeasureView();
  // customer display: cm to the nearest 0.5 (the chart tolerance is ±1–2 cm), inches to 0.1
  const fmt = (cm: number) => formatMeasure(cm, unit);
  const body = (s: SizeCode) => SIZE_SYSTEM.body[s].chestCm.map((v) => fmt(v)).join("–");

  return (
    <section aria-labelledby="jk-size-chart" className="flex flex-col gap-4" data-testid="size-chart">
      <div className="flex items-baseline justify-between gap-4">
        <h3 id="jk-size-chart" className="jk-label text-jk-ink" style={{ fontSize: 10 }}>
          {t("configurator.sizing.chartTitle")}
        </h3>
        <div role="radiogroup" aria-label={t("configurator.sizing.units")} className="flex border border-[rgb(var(--t-head)/.22)]">
          {(["cm", "in"] as const).map((u, i) => (
            <button
              key={u}
              type="button"
              role="radio"
              aria-checked={unit === u}
              onClick={() => setUnit(u)}
              className={`jk-label px-3 py-[6px] text-[10px] transition-colors duration-200 ${i ? "border-s border-[rgb(var(--t-head)/.22)]" : ""} ${
                unit === u ? "bg-jk-raised text-jk-crimson" : "text-jk-muted hover:text-jk-ink"
              }`}
            >
              <Ltr>{u}</Ltr>
            </button>
          ))}
        </div>
      </div>

      {/* the full chart, using the whole width */}
      <div className="max-w-full overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-jk-ink" data-unit={unit}>
          <colgroup>
            <col className="w-[36%] sm:w-[40%]" />
            {SIZE_CODES.map((s) => (
              <col key={s} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-[rgb(var(--t-head)/.35)]">
              <th scope="col" className="jk-cfg-meta pb-3 pe-2 text-start align-bottom text-[10px] font-normal tracking-widest2 uppercase text-jk-muted">
                {t("configurator.sizing.measurement")} <Ltr>({unit})</Ltr>
              </th>
              {SIZE_CODES.map((s) => (
                <th
                  key={s}
                  scope="col"
                  aria-current={s === selected ? "true" : undefined}
                  className={`pb-3 pt-2 text-center align-bottom text-[17px] font-semibold tracking-wide transition-colors duration-300 ${
                    s === selected ? "bg-jk-raised text-jk-crimson shadow-[inset_0_2px_0_rgb(var(--t-link))]" : ""
                  }`}
                >
                  <Ltr>{s}</Ltr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MEASUREMENTS.map((r) => {
              const lit = (active && focus === r.id) || hover === r.id;
              return (
                <tr
                  key={r.key}
                  data-testid={`size-row-${r.id}`}
                  data-active={lit || undefined}
                  className={`jk-dashed-bottom transition-colors duration-200 ${lit ? "bg-[rgb(var(--t-link)/.06)]" : ""}`}
                  onPointerEnter={() => setHover(r.id)}
                  onPointerLeave={() => setHover(null)}
                >
                  <th scope="row" className="p-0 text-start align-middle font-normal">
                    {/* a button: shows this measurement on the 3D jacket (keyboard and touch, not hover-only) */}
                    <button
                      type="button"
                      data-testid={`size-row-show-${r.id}`}
                      aria-pressed={active && focus === r.id}
                      aria-label={`${r.id} — ${t(`configurator.sizing.rows.${r.label}`)}: ${t("configurator.sizing.measure.showOnJacket")}`}
                      onClick={() => {
                        const again = active && focus === r.id;
                        setActive(true);
                        setFocus(again ? null : r.id);
                      }}
                      onFocus={() => setHover(r.id)}
                      onBlur={() => setHover(null)}
                      className="flex w-full items-start gap-2 py-[14px] pe-2 text-start focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[rgb(var(--t-link))]"
                    >
                      <Badge letter={r.id} lit={lit} />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-medium leading-tight">{t(`configurator.sizing.rows.${r.label}`)}</span>
                        <span className="mt-[3px] block text-[11px] leading-snug text-jk-muted">{t(`configurator.sizing.rows.${r.hint}`)}</span>
                      </span>
                    </button>
                  </th>
                  {SIZE_CODES.map((s) => (
                    <td
                      key={s}
                      className={`py-[14px] text-center align-middle text-[15px] tabular-nums transition-colors duration-300 ${
                        s === selected ? "bg-jk-raised font-semibold text-jk-crimson" : ""
                      }`}
                    >
                      <Ltr>{fmt(measurementCm(s, r))}</Ltr>
                    </td>
                  ))}
                </tr>
              );
            })}
            <tr>
              <th scope="row" className="py-3 pe-2 text-start align-middle text-[12px] font-normal leading-snug text-jk-muted">
                {t("configurator.sizing.rows.body")}
              </th>
              {SIZE_CODES.map((s) => (
                <td key={s} className={`py-3 text-center align-middle text-[11px] leading-tight tabular-nums text-jk-muted ${s === selected ? "bg-jk-raised" : ""}`}>
                  <Ltr>{body(s)}</Ltr>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs leading-[1.55] text-jk-muted">
        {t("configurator.sizing.tolerance")} {t("configurator.sizing.chartNote")}
      </p>
    </section>
  );
}

/** Letter marker shared by the table rows and the guides on the jacket (always Latin, LTR). */
function Badge({ letter, lit }: { letter: string; lit?: boolean }) {
  return (
    <bdi
      dir="ltr"
      aria-hidden="true"
      className={`inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full bg-[rgb(var(--t-link))] text-[11px] font-bold leading-none text-white transition-shadow duration-200 ${
        lit ? "shadow-[0_0_0_3px_rgb(var(--t-link)/.22)]" : ""
      }`}
    >
      {letter}
    </bdi>
  );
}
