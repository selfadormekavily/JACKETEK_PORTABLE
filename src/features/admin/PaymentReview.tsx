import { useState } from "react";
import { formatPrice } from "@/features/cart/pricing";
import type { CashPayment, Order } from "@/features/cart/types";
import { approveDeposit, ApiError, receiptUrl, recordBalance, rejectDeposit, type LedgerEntry, type ReceiptEntry } from "./api";
import { METHOD_LABEL, POINT_LABEL, SOURCE_LABEL, STATUS_LABEL } from "./paymentLabels";

const STATUS_TONE: Record<string, string> = {
  DEPOSIT_PENDING: "bg-[rgb(var(--brand-crimson)/.12)] text-jk-crimson",
  DEPOSIT_PAID: "bg-[rgb(var(--brand-navy)/.1)] text-jk-ink",
  FULLY_PAID: "bg-jk-navy text-jk-paper",
  PAYMENT_REJECTED: "bg-jk-crimson text-jk-paper",
  RECEIPT_PENDING: "bg-[rgb(var(--brand-crimson)/.12)] text-jk-crimson",
  RECEIPT_APPROVED: "bg-[rgb(var(--brand-navy)/.1)] text-jk-ink",
  RECEIPT_REJECTED: "bg-jk-crimson text-jk-paper",
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span className={`inline-block max-w-[11rem] px-2 py-[3px] text-[12px] leading-[1.35] font-medium ${STATUS_TONE[status] ?? "bg-jk-raised text-jk-muted"}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-GB") : "—");
const NAME_KEY = "jacketek-admin-name";

/**
 * One order's money: the accounting summary (total / deposit required /
 * received / remaining), the cash payment QR's reference (the cashier's
 * PIN is never shown or known here), every transfer screenshot — rejected
 * ones stay — with the review actions for the pending one, and the ledger.
 */
export default function PaymentReview({
  order,
  transactions: initial,
  receipts: initialReceipts,
  cashPayment,
}: {
  order: Order;
  transactions: LedgerEntry[];
  receipts: ReceiptEntry[];
  cashPayment: CashPayment | null;
}) {
  const [payment, setPayment] = useState(order.payment);
  const [transactions, setTransactions] = useState(initial);
  const [receipts, setReceipts] = useState(initialReceipts);
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const legacy = payment.depositRequired === undefined;

  async function act(kind: "approve" | "reject" | "balance") {
    if (kind === "reject" && !window.confirm("Reject this payment? The customer's deposit will show as rejected.")) return;
    if (kind === "balance" && !window.confirm(`Record the remaining ${formatPrice(payment.balance ?? null)} as received?`)) return;
    setBusy(true);
    setError(null);
    localStorage.setItem(NAME_KEY, name);
    try {
      const r = kind === "approve" ? await approveDeposit(order.id, name) : kind === "reject" ? await rejectDeposit(order.id, name, reason) : await recordBalance(order.id, name, "");
      setPayment(r.payment);
      setTransactions(r.transactions);
      setReceipts(r.receipts);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't update the payment.");
    } finally {
      setBusy(false);
    }
  }

  if (legacy) {
    return (
      <dl className="text-[14px]">
        <Row label="Method" value={METHOD_LABEL[payment.method] ?? payment.method} />
        <Row label="Payment status" value={STATUS_LABEL[payment.status] ?? payment.status} />
        <Row label="Subtotal" value={formatPrice(order.pricing.subtotal)} />
        <Row label="Delivery" value={formatPrice(order.pricing.delivery)} />
        <Row label="Total" value={formatPrice(order.pricing.total)} />
      </dl>
    );
  }

  const pending = payment.status === "DEPOSIT_PENDING";
  return (
    <div data-testid="payment-review">
      <div className="flex flex-wrap items-center gap-3 py-2">
        <StatusPill status={payment.status} />
        <span className="text-[14px] text-jk-muted">{METHOD_LABEL[payment.method] ?? payment.method}</span>
      </div>
      <dl className="text-[14px]">
        <Row label="Jackets" value={formatPrice(order.pricing.subtotal)} />
        <Row label="Delivery fee" value={formatPrice(order.pricing.delivery)} />
        <Row label="Total order value" value={formatPrice(order.pricing.total)} strong />
        <Row label="Deposit required (50%)" value={formatPrice(payment.depositRequired ?? null)} />
        <Row label="Deposit received" value={formatPrice(payment.depositReceived ?? 0)} />
        <Row label="Remaining" value={formatPrice(payment.balance ?? null)} strong />
        <Row label="Submitted" value={when(payment.submittedAt)} />
        <Row label="Deposit confirmed" value={when(payment.depositConfirmedAt)} />
        {payment.location && <Row label="Payment point" value={POINT_LABEL[payment.pointId ?? ""] ?? payment.location} />}
        {cashPayment && <Row label="Payment reference" value={`${cashPayment.reference} · QR ${cashPayment.status.toLowerCase()}`} />}
        {payment.cashCode && <Row label="Printed cash code (retired)" value={`${payment.cashCode.status} · ${when(payment.cashCode.redeemedAt)} · ${payment.cashCode.id}`} />}
        {payment.reviewedAt && <Row label="Reviewed" value={`${when(payment.reviewedAt)} by ${payment.reviewedBy ?? "admin"}`} />}
        {payment.rejectionReason && <Row label="Rejection reason" value={payment.rejectionReason} />}
      </dl>

      {receipts.length > 0 && (
        <div className="mt-5 flex flex-col gap-5" data-testid="receipt-history">
          <p className="jk-label-xs text-jk-muted">
            Transfer screenshots ({receipts.length}){receipts.length > 1 ? " — newest first; earlier ones are kept for the record" : ""}
          </p>
          {[...receipts].reverse().map((r, i) => (
            <div key={r.id} className={i > 0 ? "opacity-80" : ""} data-testid={`receipt-${r.status.toLowerCase()}`}>
              <p className="flex flex-wrap items-center gap-2 text-[13px]">
                <StatusPill status={`RECEIPT_${r.status}`} />
                <span className="text-jk-muted">
                  Uploaded {when(r.uploadedAt)}
                  {r.reviewedAt ? ` · reviewed ${when(r.reviewedAt)} by ${r.reviewedBy ?? "admin"}` : ""}
                </span>
              </p>
              {r.rejectionReason && <p className="mt-1 text-[13px] text-jk-accent">Reason: {r.rejectionReason}</p>}
              <a href={receiptUrl(order.id, r.id)} target="_blank" rel="noreferrer" className="mt-2 block w-fit border border-[rgb(var(--t-head)/.18)] bg-jk-raised p-2">
                <img src={receiptUrl(order.id, r.id)} alt={`Qi Card transfer screenshot ${receipts.length - i}`} className={`${i === 0 ? "max-h-[360px]" : "max-h-[160px]"} max-w-full object-contain`} />
              </a>
            </div>
          ))}
          {pending && (
            <p className="text-[13px] text-jk-muted">
              Compare the amount ({formatPrice(payment.depositRequired ?? null)}) and the transfer time with the Qi Card wallet before approving.
            </p>
          )}
        </div>
      )}

      {(pending || payment.status === "DEPOSIT_PAID") && (
        <div className="mt-6 flex flex-col gap-3 border-t border-dashed border-[rgb(var(--t-head)/.25)] pt-5">
          <label className="flex flex-col gap-1 text-[13px]">
            <span className="jk-label-xs text-jk-muted">Your name (recorded with the decision)</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="h-10 border border-[rgb(var(--t-head)/.22)] bg-jk-raised px-3 text-[14px]" />
          </label>
          {pending && (
            <>
              <label className="flex flex-col gap-1 text-[13px]">
                <span className="jk-label-xs text-jk-muted">Rejection reason (optional)</span>
                <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className="h-10 border border-[rgb(var(--t-head)/.22)] bg-jk-raised px-3 text-[14px]" />
              </label>
              <div className="flex flex-wrap gap-3">
                <button type="button" disabled={busy} onClick={() => act("approve")} className="jk-btn-primary min-h-11 px-5" data-testid="approve-deposit">
                  Approve deposit
                </button>
                <button type="button" disabled={busy} onClick={() => act("reject")} className="min-h-11 border border-jk-accent px-5 text-[13px] font-semibold uppercase tracking-[0.12em] text-jk-accent" data-testid="reject-payment">
                  Reject payment
                </button>
              </div>
            </>
          )}
          {payment.status === "DEPOSIT_PAID" && (payment.balance ?? 0) > 0 && (
            <button type="button" disabled={busy} onClick={() => act("balance")} className="w-fit min-h-11 border border-[rgb(var(--t-head)/.4)] px-5 text-[13px] font-semibold uppercase tracking-[0.12em]">
              Record balance received ({formatPrice(payment.balance ?? null)})
            </button>
          )}
          {error && <p className="text-[13px] text-jk-accent">{error}</p>}
        </div>
      )}

      <p className="jk-label-xs mt-7 text-jk-muted">Ledger</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-jk-ink">
              {["Date", "Type", "Method", "Amount", "Status", "By / reference"].map((h) => (
                <th key={h} className="py-2 pr-3 font-semibold text-jk-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {transactions.map((t) => (
              <tr key={t.id} className="jk-dashed-bottom align-top">
                <td className="py-2 pr-3 whitespace-nowrap">{when(t.createdAt)}</td>
                <td className="py-2 pr-3">{t.type.replace("_", " ").toLowerCase()}</td>
                <td className="py-2 pr-3">{METHOD_LABEL[t.method] ?? t.method}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{formatPrice(t.amount)}</td>
                <td className="py-2 pr-3">{t.status.toLowerCase()}</td>
                <td className="py-2 pr-3 text-jk-muted">
                  {[t.actor, t.notes, t.source ? SOURCE_LABEL[t.source] ?? t.source : null, t.reference].filter(Boolean).join(" · ")}
                  <span className="block text-[11px] opacity-70">{t.id}</span>
                </td>
              </tr>
            ))}
            {transactions.length === 0 && (
              <tr>
                <td colSpan={6} className="py-3 text-jk-muted">
                  No transactions.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="jk-dashed-bottom grid grid-cols-[minmax(140px,40%)_1fr] gap-4 py-2">
      <dt className="text-jk-muted">{label}</dt>
      <dd className={strong ? "font-semibold" : ""}>{value}</dd>
    </div>
  );
}
