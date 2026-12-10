import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  APPROVAL_REFERENCE_MIN,
  fetchProductionTechPack,
  generateProductionTechPack,
  productionTechPackPdfUrl,
  type ProductionTechPackState,
} from "@/features/admin/api";
import { isApprovalReferenceValid, jacketTechPackViews, type JacketTechPackView } from "@/features/admin/productionTechPack";

/**
 * PRODUCTION TECH PACK — the order's one production document, generated on the server from the active
 * master (R2-CHG07) and the jacket's approved design snapshot. Nothing is sent anywhere: the admin
 * downloads the PDF and forwards it.
 */
export default function ProductionTechPackPanel({ orderId }: { orderId: string }) {
  const [state, setState] = useState<ProductionTechPackState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchProductionTechPack(orderId).then(
        (s) => (setState(s), setLoadError(null)),
        (err: Error) => setLoadError(err.message)
      ),
    [orderId]
  );
  useEffect(() => void load(), [load]);

  // A pack generated in the background (approved at checkout) shows up without a reload.
  const pending = state?.techpacks.some((p) => p.status === "PENDING");
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => void load(), 4000);
    return () => clearTimeout(t);
  }, [pending, state, load]);

  return <ProductionTechPackView orderId={orderId} state={state} loadError={loadError} onChanged={load} />;
}

/** The panel's markup for a given state (also rendered by the unit tests). */
export function ProductionTechPackView({
  orderId,
  state,
  loadError,
  onChanged,
}: {
  orderId: string;
  state: ProductionTechPackState | null;
  loadError: string | null;
  onChanged: () => void;
}) {
  const jackets = state ? jacketTechPackViews(state) : [];
  return (
    <section aria-labelledby="ptp-title" className="border-2 border-jk-ink bg-jk-raised/70 p-6">
      <h2 id="ptp-title" className="jk-label">
        Production Tech Pack{state?.master.revision ? ` — ${state.master.revision}` : ""}
      </h2>
      {state?.master.revision && (
        <p className="mt-2 text-[13px] text-jk-muted">
          Master {state.master.revision}
          {state.master.approvalStatus ? ` · ${state.master.approvalStatus.replace(/_/g, " ").toLowerCase()}` : ""}
        </p>
      )}
      {state?.master.error && (
        <p role="alert" className="mt-3 text-[13px] leading-[1.5] text-jk-accent">
          The active master can't be used: {state.master.error}
        </p>
      )}
      {loadError && (
        <p role="alert" className="mt-3 text-[13px] text-jk-accent">
          {loadError}
        </p>
      )}
      {!state && !loadError && <p className="jk-label-xs mt-4 text-jk-muted">Loading…</p>}

      <div className="mt-5 flex flex-col gap-6">
        {jackets.map((j) => (
          <JacketTechPack key={j.line} orderId={orderId} view={j} many={jackets.length > 1} onChanged={onChanged} />
        ))}
      </div>

      <p className="mt-6 text-[12px] leading-[1.5] text-jk-muted">
        Nothing is sent automatically — download the Tech Pack and send it to the factory yourself.
      </p>
    </section>
  );
}

function JacketTechPack({ orderId, view: j, many, onChanged }: { orderId: string; view: JacketTechPackView; many: boolean; onChanged: () => void }) {
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const referenceOk = !j.needsReference || isApprovalReferenceValid(reference);

  const generate = useCallback(async () => {
    if (!referenceOk) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await generateProductionTechPack(orderId, j.line, j.needsReference ? reference.trim() : undefined);
      const t = r.techpack;
      setMessage(
        t.status === "GENERATED"
          ? { error: false, text: `${t.reused ? "Already generated" : "Generated"}: ${t.pages ?? "?"} pages, master ${t.masterRevision}.` }
          : { error: t.status === "FAILED", text: t.status === "FAILED" ? (t.error ?? "Generation failed.") : "Generating…" }
      );
      setReference("");
    } catch (err) {
      setMessage({ error: true, text: err instanceof Error ? err.message : "Something went wrong." });
    } finally {
      setBusy(false);
      onChanged();
    }
  }, [orderId, j.line, j.needsReference, reference, referenceOk, onChanged]);

  const statusClass = j.status === "GENERATED" ? "text-jk-ink" : "text-jk-accent";
  const inputId = `ptp-ref-${j.line}`;
  return (
    <div data-jacket={j.jacketId}>
      {many && <p className="jk-label-xs mb-2 text-jk-muted">Jacket {j.line}</p>}
      <dl className="text-[14px]">
        <Row label="Status" value={<span className={`font-semibold ${statusClass}`}>{j.statusLabel}</span>} />
        <Row label="Size" value={j.size ?? "—"} />
        <Row label="Jacket ID" value={j.jacketId} />
        <Row label="Master" value={j.masterRevision ?? "—"} />
        {j.generatedAt && <Row label="Generated" value={new Date(j.generatedAt).toLocaleString("en-GB")} />}
        {j.pages != null && <Row label="Pages" value={String(j.pages)} />}
        {j.approval && (
          <Row
            label="Customer approval"
            value={`${j.approval.reference || j.approval.method} · ${new Date(j.approval.approvedAt).toLocaleString("en-GB")}`}
          />
        )}
      </dl>

      {j.status === "GENERATED" && j.pack && (
        <div className="mt-4">
          <a href={productionTechPackPdfUrl(orderId, j.pack)} download className="jk-btn-primary w-full">
            Download Tech Pack
          </a>
          <a href={productionTechPackPdfUrl(orderId, j.pack, true)} target="_blank" rel="noopener" className="jk-label jk-link mt-3 inline-block text-jk-ink">
            Open Tech Pack
          </a>
        </div>
      )}

      {j.error && (
        <p role="alert" className="mt-3 text-[13px] leading-[1.5] text-jk-accent">
          {j.error}
        </p>
      )}

      {j.action && (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
        >
          {j.needsReference && (
            <>
              <label htmlFor={inputId} className="jk-label-xs block text-jk-ink">
                Customer approval reference (required)
              </label>
              <textarea
                id={inputId}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                rows={2}
                maxLength={300}
                required
                minLength={APPROVAL_REFERENCE_MIN}
                placeholder="How and when the customer confirmed the final design"
                className="mt-2 w-full border border-[rgb(var(--t-head)/.25)] bg-white px-3 py-2 text-[14px]"
              />
            </>
          )}
          <button
            type="submit"
            disabled={busy || !referenceOk}
            className={`${j.status === "GENERATED" ? "jk-label jk-link text-jk-ink" : "jk-btn-primary w-full"} mt-3 disabled:opacity-50`}
          >
            {busy ? "Generating… (up to a minute)" : j.action.label}
          </button>
        </form>
      )}

      {message && (
        <p role={message.error ? "alert" : "status"} className={`mt-3 text-[13px] leading-[1.5] ${message.error ? "text-jk-accent" : "text-jk-muted"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="jk-dashed-bottom grid grid-cols-[110px_1fr] gap-3 py-1.5">
      <dt className="jk-label-xs leading-[22px] text-jk-muted">{label}</dt>
      <dd className="leading-[22px] [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}
