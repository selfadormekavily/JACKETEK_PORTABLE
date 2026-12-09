import { useId, useState, type FormEvent } from "react";
import Ltr from "@/i18n/Ltr";
import { useI18n } from "@/i18n/useI18n";
import { parseMeasure, recommendSize, SIZE_SYSTEM, type FitPreference, type InputError, type SizeCode, type SizingResult } from "./recommend";

type Props = {
  /** the size the customer has chosen (never set by this component on its own) */
  selected: SizeCode | null;
  /** called only when the customer presses "Select size …" */
  onSelect: (size: SizeCode) => void;
};

export default function FindYourSize({ selected, onSelect }: Props) {
  const { t } = useI18n();
  const id = useId();
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [chest, setChest] = useState("");
  const [fit, setFit] = useState<FitPreference>("regular");
  const [result, setResult] = useState<SizingResult | null>(null);
  const R = SIZE_SYSTEM.model.inputRange;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setResult(recommendSize({ heightCm: parseMeasure(height), weightKg: parseMeasure(weight), chestCm: parseMeasure(chest), fit }));
  };
  const errors = result && !result.ok ? result.errors : [];
  const errText = (k: InputError) =>
    t(`configurator.sizing.errors.${k}`, k.startsWith("height") ? { min: R.heightCm[0], max: R.heightCm[1] } : k.startsWith("weight") ? { min: R.weightKg[0], max: R.weightKg[1] } : { min: R.chestCm[0], max: R.chestCm[1] });

  const field = (key: "height" | "weight" | "chest", value: string, set: (v: string) => void, unit: string, required: boolean) => {
    const err = errors.find((x) => x.startsWith(key));
    return (
      <label className="flex min-w-0 flex-col gap-1" htmlFor={`${id}-${key}`}>
        <span className="jk-cfg-meta text-[10px] tracking-widest2 uppercase text-jk-muted">{t(`configurator.sizing.${key}`)}</span>
        <span className={`flex items-baseline gap-2 border-b pb-[6px] transition-colors duration-200 ${err ? "border-jk-crimson" : "border-fidelio-black/15 focus-within:border-fidelio-black"}`}>
          <input
            id={`${id}-${key}`}
            inputMode="decimal"
            autoComplete="off"
            dir="ltr"
            value={value}
            required={required}
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? `${id}-${key}-err` : undefined}
            onChange={(e) => set(e.target.value)}
            className="w-full min-w-0 bg-transparent text-[15px] text-jk-ink tabular-nums outline-none placeholder:text-jk-muted"
            data-testid={`sizing-${key}`}
          />
          <Ltr className="text-[11px] text-jk-muted">{unit}</Ltr>
        </span>
        {err && (
          <span id={`${id}-${key}-err`} role="alert" className="text-[11px] leading-snug text-jk-crimson">
            {errText(err)}
          </span>
        )}
      </label>
    );
  };

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4 border border-[rgb(var(--t-head)/.14)] bg-jk-raised/40 p-4 sm:p-5" data-testid="find-your-size">
      <div className="flex flex-col gap-1">
        <h3 id={`${id}-title`} className="text-[17px] font-semibold tracking-wide text-jk-ink">
          {t("configurator.sizing.finderTitle")}
        </h3>
        <p className="text-xs leading-[1.5] text-jk-muted">{t("configurator.sizing.finderIntro")}</p>
      </div>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3">
          {field("height", height, setHeight, "cm", true)}
          {field("weight", weight, setWeight, "kg", true)}
          <div className="col-span-2 sm:col-span-1">{field("chest", chest, setChest, "cm", false)}</div>
        </div>
        <p className="-mt-2 text-[11px] leading-snug text-jk-muted">{t("configurator.sizing.chestHint")}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="radiogroup" aria-label={t("configurator.sizing.fit")} className="flex border border-[rgb(var(--t-head)/.22)]">
            {(["regular", "roomy"] as const).map((f, i) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={fit === f}
                onClick={() => setFit(f)}
                className={`jk-label px-3 py-[9px] text-[10px] transition-colors duration-200 ${i ? "border-s border-[rgb(var(--t-head)/.22)]" : ""} ${
                  fit === f ? "bg-jk-raised text-jk-crimson shadow-[inset_0_0_0_1.5px_rgb(var(--t-link))]" : "text-jk-muted hover:text-jk-ink"
                }`}
              >
                {t(f === "regular" ? "configurator.sizing.fitRegular" : "configurator.sizing.fitRoomy")}
              </button>
            ))}
          </div>
          <button type="submit" className="jk-label border border-jk-ink bg-jk-raised px-5 py-[11px] text-jk-ink transition-colors duration-[250ms] hover:bg-jk-ink hover:text-jk-on-ink" data-testid="sizing-submit">
            {t("configurator.sizing.submit")}
          </button>
        </div>
      </form>
      {result?.ok && <Result result={result} fit={fit} selected={selected} onSelect={onSelect} />}
    </section>
  );
}

function Result({ result: r, fit, selected, onSelect }: { result: Extract<SizingResult, { ok: true }>; fit: FitPreference } & Props) {
  const { t } = useI18n();
  const chart = SIZE_SYSTEM.chart;
  const lines: string[] = [];
  if (r.basis === "measuredChest")
    lines.push(
      t("configurator.sizing.explainChest", {
        chest: r.bodyChestCm,
        size: r.size,
        garment: Math.round(r.garmentChestCm),
        ease: Math.round(r.easeCm),
        fitWord: t(fit === "regular" ? "configurator.sizing.fitWordRegular" : "configurator.sizing.fitWordRoomy"),
      }),
    );
  else lines.push(t("configurator.sizing.explainEstimate", { size: r.size, lo: Math.round(r.bodyChestRangeCm[0]), hi: Math.round(r.bodyChestRangeCm[1]) }));
  if (r.outOfRange) lines.push(t(`configurator.sizing.${r.outOfRange}`));
  if (r.alternative && r.alternativeReason === "betweenSizes") {
    const [a, b] = [r.size, r.alternative].sort((x, y) => chart[x].chestCircumference - chart[y].chestCircumference) as SizeCode[];
    lines.push(t("configurator.sizing.between", { a, b, diff: Math.round(chart[b].chestCircumference - chart[a].chestCircumference) }));
  } else if (r.alternative) {
    const short = r.alternativeReason === "sleeveShort";
    lines.push(
      t("configurator.sizing.sleeveAlt", {
        size: r.size,
        alt: r.alternative,
        direction: t(short ? "configurator.sizing.dirShort" : "configurator.sizing.dirLong"),
        longerShorter: t(short ? "configurator.sizing.longer" : "configurator.sizing.shorter"),
        diff: Math.abs(chart[r.alternative].sleeveLength - chart[r.size].sleeveLength),
      }),
    );
  } else if (r.sleeve === "slightlyShort" || r.sleeve === "short") lines.push(t("configurator.sizing.sleeveShort"));
  else if (r.sleeve === "slightlyLong" || r.sleeve === "long") lines.push(t("configurator.sizing.sleeveLong"));

  const choice = (s: SizeCode, primary: boolean) =>
    selected === s ? (
      <span key={s} className="jk-label inline-flex items-center gap-2 px-1 py-[11px] text-jk-crimson" role="status" data-testid={`sizing-selected-${s}`}>
        ✓ {t("configurator.sizing.selected", { size: s })}
      </span>
    ) : (
      <button
        key={s}
        type="button"
        onClick={() => onSelect(s)}
        data-testid={`sizing-use-${s}`}
        className={`jk-label px-5 py-[11px] transition-colors duration-[250ms] ${
          primary ? "bg-jk-btn text-jk-btn-text hover:bg-jk-btn-hover" : "border border-jk-ink bg-jk-raised text-jk-ink hover:bg-jk-ink hover:text-jk-on-ink"
        }`}
      >
        {t("configurator.sizing.useSize", { size: s })}
      </button>
    );

  return (
    <div className="jk-dashed-top flex flex-col gap-3 pt-4" aria-live="polite" data-testid="sizing-result">
      <p className="flex items-baseline gap-3">
        <span className="jk-cfg-meta text-[10px] tracking-widest2 uppercase text-jk-muted">{t("configurator.sizing.recommended")}</span>
        <bdi dir="ltr" className="text-[28px] font-semibold leading-none text-jk-crimson" data-testid="sizing-recommended">
          {r.size}
        </bdi>
        {r.alternative && (
          <span className="text-[15px] text-jk-muted">
            / <Ltr>{r.alternative}</Ltr>
          </span>
        )}
      </p>
      {lines.map((l) => (
        <p key={l} className="text-[13px] leading-[1.55] text-jk-ink">
          {l}
        </p>
      ))}
      <p className="text-[11px] leading-snug text-jk-muted">{t("configurator.sizing.estimateNote")}</p>
      <p className="border-s-2 border-jk-crimson bg-jk-raised px-3 py-2 text-[12px] font-medium leading-[1.55] text-jk-ink" data-testid="sizing-warning">
        {t("configurator.sizing.warning")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {choice(r.size, true)}
        {r.alternative && choice(r.alternative, false)}
      </div>
      {selected && (selected === r.size || selected === r.alternative) && <p className="text-[11px] text-jk-muted">{t("configurator.sizing.selectedNote")}</p>}
    </div>
  );
}
