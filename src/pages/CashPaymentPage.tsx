import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Wordmark from "@/components/Wordmark";
import { formatPaymentReference } from "@/features/cart/payment";
import { formatIqd } from "@/features/cart/pricing";
import Ltr from "@/i18n/Ltr";
import { localizeServerMessage } from "@/i18n/serverErrors";
import { useDocumentTitle, useI18n } from "@/i18n/useI18n";
import { ROUTES } from "@/lib/routes";

/**
 * The payment point's cashier page — opened by scanning a customer's
 * payment QR with any phone camera (/cash-payment/verify/:token), or by
 * typing the PAY-XXXXXX reference (/cash-payment). Phone-first, no site
 * navigation: Book Center → the order → the deposit to collect (read from
 * the server, never editable) → the payment point's PIN → confirm.
 *
 * The PIN is only typed here and sent with the confirmation; the server
 * checks it (it is never part of this code, the QR or the page).
 */
type Payment = {
  state: "PAYABLE" | "PAID" | "NOT_PAYABLE";
  token: string;
  orderId: string | null;
  paymentPoint: { id: string; name: string };
  customerName?: string;
  phone?: string;
  total?: number;
  deposit?: number;
  remaining?: number;
  paymentStatus?: "UNPAID" | "DEPOSIT_PENDING" | "DEPOSIT_PAID" | "FULLY_PAID" | "PAYMENT_REJECTED";
  confirmed?: { amount: number; at: string } | null;
  already?: boolean;
};

class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function call(path: string, body?: unknown): Promise<Payment> {
  const res = await fetch(`/api/cash-payment/${path}`, {
    method: body === undefined ? "GET" : "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json", "X-JACKETEK-Auth": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as { payment?: Payment; error?: string } | null;
  if (!res.ok || !data?.payment) throw new ApiError(res.status, data?.error ?? "");
  return data.payment;
}

function Shell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <main className="jk-cashier">
      <header className="jk-cashier__bar">
        <Wordmark compact />
        <span className="jk-label text-jk-muted">{t("cashier.title")}</span>
      </header>
      <div className="jk-cashier__body">{children}</div>
    </main>
  );
}

export default function CashPaymentPage() {
  const { token } = useParams();
  useDocumentTitle("meta.title.cashPayment");
  return <Shell>{token ? <Verify token={token} /> : <ManualReference />}</Shell>;
}

function Verify({ token }: { token: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [payment, setPayment] = useState<Payment | null>(null);
  const [problem, setProblem] = useState<"invalid" | "error" | null>(null);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const pinInput = useRef<HTMLInputElement>(null);
  const via = new URLSearchParams(window.location.search).get("via") === "reference" ? "reference" : "qr";

  useEffect(() => {
    let active = true;
    call(`verify/${encodeURIComponent(token)}`)
      .then((p) => active && setPayment(p))
      .catch((err) => active && setProblem(err instanceof ApiError && (err.status === 404 || err.status === 429) ? "invalid" : "error"));
    return () => {
      active = false;
    };
  }, [token]);

  const money = (n: number | undefined) => (n === undefined ? "—" : `${formatIqd(n)} ${t("cart.price.currency")}`);
  const when = (iso: string) =>
    new Date(iso).toLocaleString(i18n.isRtl ? "ar-IQ-u-nu-latn" : "en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  if (problem === "invalid") return <Notice tone="error" title={t("cashier.invalidTitle")} body={t("cashier.invalidBody")} manual />;
  if (problem === "error") return <Notice tone="error" title={t("cashier.error")} />;
  if (!payment) return <p className="jk-body py-10 text-center" role="status">{t("cashier.loading")}</p>;
  if (payment.state === "NOT_PAYABLE")
    return <Notice tone="error" title={t("cashier.notPayableTitle")} body={t("cashier.notPayableBody")} orderId={payment.orderId} />;

  async function confirm() {
    setSending(true);
    setPinError(null);
    try {
      const result = await call(`verify/${encodeURIComponent(token)}/confirm`, { pin, expectedDeposit: payment!.deposit, via });
      setPin("");
      setJustConfirmed(!result.already);
      setPayment(result);
    } catch (err) {
      setReviewing(false);
      setPinError(err instanceof ApiError && err.message ? localizeServerMessage(err.message, i18n) : t("cashier.error"));
      if (err instanceof ApiError && err.status === 409) {
        // The order changed (amount / status): show what the server has now.
        call(`verify/${encodeURIComponent(token)}`).then(setPayment).catch(() => undefined);
      }
      setTimeout(() => pinInput.current?.focus(), 0);
    } finally {
      setSending(false);
    }
  }

  function review(e: FormEvent) {
    e.preventDefault();
    if (!pin.trim()) {
      setPinError(t("cashier.pinMissing"));
      pinInput.current?.focus();
      return;
    }
    setPinError(null);
    setReviewing(true);
  }

  const paid = payment.state === "PAID";
  return (
    <div className="flex flex-col gap-5">
      <p className="jk-cashier__point" dir="ltr">
        {payment.paymentPoint.name}
      </p>

      {paid && (
        <div className="jk-cashier__success" role="status" data-testid="cashier-paid">
          <p className="text-[19px] font-semibold leading-[1.3]">{justConfirmed ? t("cashier.doneTitle") : t("cashier.alreadyTitle")}</p>
          {payment.confirmed && (
            <dl className="jk-cashier__rows mt-3">
              <Row label={t("cashier.confirmedAmount")} value={money(payment.confirmed.amount)} strong />
              <Row label={t("cashier.confirmedAt")} value={<span dir="auto">{when(payment.confirmed.at)}</span>} />
            </dl>
          )}
        </div>
      )}

      <section className="jk-cashier__card" aria-label={t("cashier.order")}>
        <dl className="jk-cashier__rows">
          <Row label={t("cashier.order")} value={<Ltr>#{payment.orderId}</Ltr>} strong />
          <Row label={t("cashier.customer")} value={<span dir="auto">{payment.customerName}</span>} />
          <Row label={t("cashier.phone")} value={<Ltr>{payment.phone}</Ltr>} />
          <Row label={t("cashier.total")} value={money(payment.total)} />
        </dl>
        <div className="jk-cashier__deposit" data-testid="cashier-deposit">
          <p className="jk-label-xs">{t("cashier.deposit")}</p>
          <p className="jk-cashier__amount">{money(payment.deposit)}</p>
        </div>
        <dl className="jk-cashier__rows">
          <Row label={t("cashier.remaining")} value={money(payment.remaining)} />
          <Row label={t("cashier.point")} value={<Ltr>{payment.paymentPoint.name}</Ltr>} />
          <Row
            label={t("cashier.status")}
            value={<span data-testid="cashier-status">{t(`cashier.statusLabel.${payment.paymentStatus ?? "UNPAID"}`)}</span>}
          />
        </dl>
      </section>

      {!paid && !reviewing && (
        <form className="jk-cashier__pin" onSubmit={review} noValidate>
          <p className="text-[14px] leading-[1.55] text-jk-body">{t("cashier.collect")}</p>
          <label className="flex flex-col gap-2">
            <span className="jk-label text-jk-ink" style={{ fontSize: 11 }}>
              {t("cashier.pinLabel")}
            </span>
            <input
              ref={pinInput}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              name="cashier-pin"
              dir="ltr"
              maxLength={32}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              aria-invalid={pinError ? true : undefined}
              aria-describedby="cashier-pin-error"
              className="jk-cashier__input"
              data-testid="cashier-pin"
            />
          </label>
          <p id="cashier-pin-error" role="alert" className="min-h-[1.2em] text-[14px] font-medium text-jk-accent">
            {pinError}
          </p>
          <button type="submit" className="jk-btn-primary w-full" data-testid="cashier-continue">
            {t("cashier.continue")}
          </button>
        </form>
      )}

      {!paid && reviewing && (
        <div className="jk-cashier__review" role="dialog" aria-modal="false" aria-labelledby="cashier-review-title" data-testid="cashier-review">
          <p id="cashier-review-title" className="jk-label-xs text-jk-muted">
            {t("cashier.reviewTitle")}
          </p>
          <p className="jk-cashier__amount">{money(payment.deposit)}</p>
          <p className="jk-label-xs mt-3 text-jk-muted">{t("cashier.reviewOrder")}</p>
          <p className="text-[20px] font-semibold text-jk-ink">
            <Ltr>{payment.orderId}</Ltr>
          </p>
          <button type="button" className="jk-btn-primary mt-5 w-full" onClick={confirm} disabled={sending} data-testid="cashier-confirm">
            {sending ? t("cashier.confirming") : t("cashier.confirm")}
          </button>
          <button type="button" className="jk-label jk-link mt-4 text-jk-ink" onClick={() => setReviewing(false)} disabled={sending}>
            {t("cashier.back")}
          </button>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className="jk-cashier__row">
      <dt>{label}</dt>
      <dd className={strong ? "font-semibold text-jk-ink" : undefined}>{value}</dd>
    </div>
  );
}

function Notice({ tone, title, body, orderId, manual = false }: { tone: "error"; title: string; body?: string; orderId?: string | null; manual?: boolean }) {
  const { t } = useI18n();
  return (
    <div className={`jk-cashier__notice jk-cashier__notice--${tone}`} role="alert" data-testid="cashier-notice">
      <p className="text-[18px] font-semibold leading-[1.35]">{title}</p>
      {orderId && (
        <p className="mt-2 text-[15px]">
          {t("cashier.order")}: <Ltr>#{orderId}</Ltr>
        </p>
      )}
      {body && <p className="mt-2 text-[14.5px] leading-[1.55]">{body}</p>}
      {manual && (
        <Link to={ROUTES.cashPayment} className="jk-label jk-link mt-4 inline-block text-jk-ink">
          {t("cashier.manualLink")}
        </Link>
      )}
    </div>
  );
}

/** No QR scan: the cashier types the customer's PAY-XXXXXX reference. */
function ManualReference() {
  const i18n = useI18n();
  const { t } = i18n;
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function find(e: FormEvent) {
    e.preventDefault();
    const ref = formatPaymentReference(value);
    if (ref.length !== 10) return setError(localizeServerMessage("This payment reference isn't valid.", i18n));
    setBusy(true);
    setError(null);
    try {
      const p = await call(`reference/${encodeURIComponent(ref)}`);
      navigate(`${ROUTES.cashPayment}/verify/${p.token}?via=reference`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError && err.message ? localizeServerMessage(err.message, i18n) : t("cashier.error"));
      setBusy(false);
    }
  }

  return (
    <form className="jk-cashier__card flex flex-col gap-4" onSubmit={find} noValidate>
      <p className="text-[19px] font-semibold text-jk-ink">{t("cashier.manualTitle")}</p>
      <p className="text-[14px] leading-[1.55] text-jk-body">{t("cashier.manualHint")}</p>
      <label className="flex flex-col gap-2">
        <span className="jk-label text-jk-ink" style={{ fontSize: 11 }}>
          {t("cashier.manualLabel")}
        </span>
        <input
          className="jk-cashier__input"
          dir="ltr"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={14}
          placeholder="PAY-XXXXXX"
          value={value}
          onChange={(e) => setValue(formatPaymentReference(e.target.value))}
          aria-invalid={error ? true : undefined}
          data-testid="cashier-reference"
        />
      </label>
      <p role="alert" className="min-h-[1.2em] text-[14px] font-medium text-jk-accent">
        {error}
      </p>
      <button type="submit" className="jk-btn-primary w-full" disabled={busy} data-testid="cashier-find">
        {t("cashier.manualFind")}
      </button>
    </form>
  );
}
