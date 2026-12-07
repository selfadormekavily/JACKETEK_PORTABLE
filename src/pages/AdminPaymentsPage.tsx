import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdminShell from "@/features/admin/AdminShell";
import { fetchPayments, receiptUrl, type PaymentRow } from "@/features/admin/api";
import { StatusPill } from "@/features/admin/PaymentReview";
import { METHOD_LABEL, POINT_LABEL } from "@/features/admin/paymentLabels";
import { formatPrice } from "@/features/cart/pricing";
import { ROUTES } from "@/lib/routes";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "DEPOSIT_PENDING", label: "Needs review" },
  { id: "DEPOSIT_PAID", label: "Deposit paid" },
  { id: "FULLY_PAID", label: "Fully paid" },
  { id: "PAYMENT_REJECTED", label: "Rejected" },
] as const;

/**
 * /admin/payments — every order on the deposit model: who, both phones, the
 * money (total / deposit required / received / remaining), method, the cash
 * code's state or the transfer receipt, and the payment status. Totals at the
 * top are summed from the same rows (each row's figures come from the ledger).
 */
export default function AdminPaymentsPage() {
  return (
    <AdminShell>
      <Payments />
    </AdminShell>
  );
}

function Payments() {
  const [rows, setRows] = useState<PaymentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");

  useEffect(() => {
    fetchPayments().then(setRows, (err: Error) => setError(err.message));
  }, []);

  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || r.status === filter), [rows, filter]);
  const sums = useMemo(() => {
    const live = (rows ?? []).filter((r) => r.status !== "PAYMENT_REJECTED");
    return {
      total: live.reduce((s, r) => s + r.total, 0),
      deposits: live.reduce((s, r) => s + r.depositRequired, 0),
      received: (rows ?? []).reduce((s, r) => s + r.depositReceived, 0),
      remaining: live.reduce((s, r) => s + r.balance, 0),
      pending: (rows ?? []).filter((r) => r.status === "DEPOSIT_PENDING").length,
    };
  }, [rows]);

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-[25px] font-medium uppercase tracking-[0.13em]">Payments</h1>
        {rows && <p className="jk-label text-jk-muted">{rows.length} orders with deposits</p>}
      </div>

      {rows && (
        <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: "Order value", value: formatPrice(sums.total) },
            { label: "Deposits required", value: formatPrice(sums.deposits) },
            { label: "Received", value: formatPrice(sums.received) },
            { label: "Remaining", value: formatPrice(sums.remaining) },
            { label: "Awaiting review", value: String(sums.pending) },
          ].map((c) => (
            <div key={c.label} className="border border-[rgb(var(--t-head)/.16)] bg-jk-raised/70 px-4 py-3">
              <dt className="jk-label-xs text-jk-muted">{c.label}</dt>
              <dd className="mt-1 text-[18px] font-medium">{c.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Filter by payment status">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`min-h-9 border px-3 text-[13px] ${filter === f.id ? "border-jk-ink bg-jk-navy text-jk-paper" : "border-[rgb(var(--t-head)/.22)]"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-8 text-[14px] text-jk-accent">{error}</p>}
      {!rows && !error && <p className="jk-label mt-8 text-jk-muted">Loading…</p>}
      {rows && shown.length === 0 && <p className="jk-body mt-8">Nothing here.</p>}

      {shown.length > 0 && (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-jk-ink">
                {["Order", "Customer", "Phones", "Total", "Deposit", "Received", "Remaining", "Method · point", "Submitted · confirmed", "Reference / receipt", "Status"].map((h) => (
                  <th key={h} scope="col" className="jk-label py-3 pr-4 font-semibold text-jk-muted">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="jk-dashed-bottom align-top">
                  <td className="whitespace-nowrap py-3 pr-4">
                    <Link to={`${ROUTES.adminOrders}/${r.id}`} className="font-medium underline-offset-4 hover:text-jk-accent hover:underline">
                      {r.id}
                    </Link>
                  </td>
                  <td className="py-3 pr-4">{r.customerName}</td>
                  <td className="whitespace-nowrap py-3 pr-4">
                    {r.phone}
                    <span className="block text-jk-muted">{r.phoneAlt ?? "—"}</span>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4">{formatPrice(r.total)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{formatPrice(r.depositRequired)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{formatPrice(r.depositReceived)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{formatPrice(r.balance)}</td>
                  <td className="py-3 pr-4">
                    {METHOD_LABEL[r.method] ?? r.method}
                    {r.pointId && <span className="block text-[12.5px] text-jk-muted">{POINT_LABEL[r.pointId] ?? r.pointId}</span>}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-jk-muted">
                    {when(r.submittedAt)}
                    {r.depositConfirmedAt && <span className="block text-jk-ink">✓ {when(r.depositConfirmedAt)}</span>}
                  </td>
                  <td className="py-3 pr-4">
                    {r.cashReference ? (
                      <span className="font-mono text-[13px]" data-testid="payment-reference">
                        {r.cashReference}
                      </span>
                    ) : r.cashCode ? (
                      `Printed code ${r.cashCode.toLowerCase()} (retired)`
                    ) : r.receiptId ? (
                      <>
                        <a href={receiptUrl(r.id, r.receiptId)} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-jk-accent">
                          View receipt
                        </a>
                        {r.rejectedReceipts > 0 && <span className="block text-[12.5px] text-jk-accent">{r.rejectedReceipts} earlier rejected</span>}
                      </>
                    ) : (
                      "—"
                    )}
                    {r.transactionId && <span className="block break-all text-[11px] text-jk-muted">{r.transactionId}</span>}
                  </td>
                  <td className="py-3 pr-4">
                    <StatusPill status={r.status} />
                    {r.status === "DEPOSIT_PENDING" && (
                      <Link to={`${ROUTES.adminOrders}/${r.id}`} className="mt-1 block text-[12.5px] text-jk-accent underline underline-offset-4">
                        Review →
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
