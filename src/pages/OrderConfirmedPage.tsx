import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { cityKey } from "@/features/cart/cities";
import { Receipt } from "@/features/cart/components/editorial";
import { PaymentPointCard, ReceiptPicker } from "@/features/cart/components/payment";
import { ArrowRight, PageShell, PageTitle, Price, PriceRows } from "@/features/cart/components/ui";
import { RECEIPT_MAX_BYTES, RECEIPT_TYPES } from "@/features/cart/payment";
import { formatIqd } from "@/features/cart/pricing";
import { getOrder, OrderSubmitError, resubmitReceipt } from "@/features/cart/orderService";
import type { Order } from "@/features/cart/types";
import Ltr from "@/i18n/Ltr";
import { localizeServerMessage } from "@/i18n/serverErrors";
import { Trans } from "@/i18n/Trans";
import { useCatalogNames } from "@/i18n/useCatalogNames";
import { useDocumentTitle, useI18n } from "@/i18n/useI18n";
import { ROUTES } from "@/lib/routes";

/** Statuses that still change (the page checks again every POLL_MS while one is shown). */
const OPEN_STATUSES = new Set(["UNPAID", "DEPOSIT_PENDING"]);
const POLL_MS = 8000;
const isPaid = (o: Order) => o.payment.status === "DEPOSIT_PAID" || o.payment.status === "FULLY_PAID";

/**
 * /order/:orderId — the order number, a thank-you, where the deposit
 * stands and a compact summary. Read live from the server (its owner only):
 * a cash order shows its payment QR for the Book Center cashier and updates
 * itself once the cashier confirms; a rejected Qi Card screenshot can be
 * replaced here. (Production data — the full design, supplier details,
 * drawings — is never shown to the customer.)
 */
export default function OrderConfirmedPage() {
  const { t } = useI18n();
  const names = useCatalogNames();
  const { orderId = "" } = useParams();
  const passed = (useLocation().state as { order?: Order } | null)?.order;
  const [order, setOrder] = useState<Order | null | undefined>(passed?.id === orderId ? passed : undefined);
  const [live, setLive] = useState(passed?.id === orderId);
  useDocumentTitle("meta.title.orderConfirmed");

  // The live order (once), then again while the deposit is still open.
  useEffect(() => {
    let active = true;
    const load = () =>
      getOrder(orderId).then((found) => {
        if (!active) return;
        if (found) {
          setOrder(found.order);
          setLive(found.live);
        } else setOrder((o) => (o === undefined ? null : o));
      });
    load();
    return () => {
      active = false;
    };
  }, [orderId]);
  const polling = Boolean(order && live && OPEN_STATUSES.has(order.payment.status));
  useEffect(() => {
    if (!polling) return;
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      getOrder(orderId).then((found) => found?.live && setOrder(found.order));
    }, POLL_MS);
    return () => clearInterval(id);
  }, [polling, orderId]);

  // The recorded city (an English name) shown in the current language.
  const city = (value: string) => {
    const key = cityKey(value);
    return key ? t(`checkout.cities.${key}`) : value;
  };

  return (
    <PageShell>
      <PageTitle eyebrow={t("order.eyebrow")}>{t("order.title")}</PageTitle>

      {order === undefined ? null : order === null ? (
        <div className="mt-10 max-w-[440px]">
          <p className="jk-body">{t("order.notFound")}</p>
          <Link to={ROUTES.home} className="jk-btn-primary mt-8 w-full sm:w-[320px]">
            {t("order.backHome")}
            <ArrowRight />
          </Link>
        </div>
      ) : (
        <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
          <div className="max-w-[520px]">
            <p className="jk-label-xs text-jk-muted">{t("order.number")}</p>
            <p className="mt-2 text-[24px] font-medium tracking-[0.04em] text-jk-ink">
              <Ltr>#{order.id}</Ltr>
            </p>
            <p className="jk-headline mt-8 text-[clamp(32px,5vw,48px)] text-jk-ink">
              {t("order.thanks")}
              <span className="jk-order-prepare mt-2 block text-[0.6em] leading-[1.15] tracking-[-0.03em] text-jk-taupe">
                {t("order.prepare")}
              </span>
            </p>
            <DepositState order={order} />
            {order.payment.method === "CASH_PAYMENT_POINT" && order.payment.cash && !isPaid(order) && order.payment.status !== "PAYMENT_REJECTED" && (
              <CashQrPanel order={order} />
            )}
            {order.payment.method === "QI_CARD_TRANSFER" && order.payment.status === "PAYMENT_REJECTED" && live && (
              <ReceiptResubmit orderId={order.id} onDone={setOrder} />
            )}
            {(order.payment.receipts?.length ?? 0) > 1 && <ReceiptHistory order={order} />}
            <p className="jk-body mt-8">
              <Trans
                k="order.callYou"
                vars={{ phone: order.customer.phone, area: order.delivery.area, city: city(order.delivery.city) }}
                tags={{ phone: (c) => <Ltr>{c}</Ltr> }}
              />
            </p>
            <Link to={ROUTES.home} className="jk-btn-primary mt-10 w-full sm:w-[320px]">
              {t("order.backHome")}
              <ArrowRight />
            </Link>
          </div>

          <Receipt title={t("order.summaryTitle")} className="self-start">
            <ul className="mb-2">
              {order.items.map((item, i) => (
                <li key={i} className="flex items-baseline justify-between gap-4 py-3">
                  <div>
                    <p className="jk-cart-product text-[13px] font-medium uppercase tracking-[0.13em] text-jk-ink">
                      {names.product(item.productName)}
                    </p>
                    <p className="mt-1 text-[13px] text-jk-muted">
                      <Trans
                        k="cart.summary.line"
                        vars={{ size: item.size ?? "—", quantity: item.quantity }}
                        tags={{ size: (c) => <Ltr>{c}</Ltr> }}
                      />
                    </p>
                  </div>
                  <p className="text-[13px] text-jk-ink">
                    <Price amount={item.lineTotal} />
                  </p>
                </li>
              ))}
            </ul>
            <PriceRows {...order.pricing} />
            <div className="jk-dashed-top mt-2 flex items-baseline justify-between gap-4 py-3">
              <span className="jk-label text-jk-muted">{t("order.payment")}</span>
              <span className="text-[14px] text-jk-ink">{t(`order.paymentMethod.${order.payment.method}`)}</span>
            </div>
            {order.pricing.deposit !== undefined && (
              <>
                <div className="jk-dashed-top flex items-baseline justify-between gap-4 py-3">
                  <span className="jk-label text-jk-muted">{t("order.deposit.paidNow")}</span>
                  <span className="text-[14px] text-jk-ink">
                    <Price amount={order.pricing.deposit} />
                  </span>
                </div>
                <div className="jk-dashed-top flex items-baseline justify-between gap-4 py-3">
                  <span className="jk-label text-jk-muted">{t("order.deposit.status")}</span>
                  <span className="text-[14px] font-medium text-jk-ink" data-testid="deposit-status">
                    {t(`order.deposit.${statusKey(order)}`)}
                  </span>
                </div>
                <div className="jk-dashed-top flex items-baseline justify-between gap-4 py-3">
                  <span className="jk-label text-jk-muted">{t("order.deposit.remaining")}</span>
                  <span className="text-[14px] text-jk-ink">
                    <Price amount={order.pricing.remaining ?? null} />
                  </span>
                </div>
              </>
            )}
          </Receipt>
        </div>
      )}
    </PageShell>
  );
}

type DepositKind = "confirmed" | "review" | "due" | "rejected";
function depositKind(order: Order): DepositKind {
  if (isPaid(order)) return "confirmed";
  if (order.payment.status === "PAYMENT_REJECTED") return "rejected";
  if (order.payment.status === "UNPAID" && order.payment.method === "CASH_PAYMENT_POINT") return "due";
  return "review";
}
const STATUS_KEY = { confirmed: "statusConfirmed", review: "statusReview", due: "statusDue", rejected: "statusRejected" } as const;
const statusKey = (order: Order) => STATUS_KEY[depositKind(order)];

/**
 * Order placed ≠ deposit confirmed: a cash deposit is confirmed when the
 * Book Center cashier records it; a Qi Card screenshot stays under review
 * until an admin approves it — never shown as paid before then.
 */
function DepositState({ order }: { order: Order }) {
  const { t } = useI18n();
  if (order.pricing.deposit === undefined) return null;
  const kind = depositKind(order);
  const amount = `${formatIqd(order.pricing.deposit)} ${t("cart.price.currency")}`;
  const title = { confirmed: t("order.deposit.confirmedTitle"), review: t("order.deposit.reviewTitle"), due: t("order.deposit.dueTitle"), rejected: t("order.deposit.rejectedTitle") }[kind];
  const body =
    kind === "confirmed" ? t("order.deposit.confirmedBody", { amount })
    : kind === "due" ? t("order.deposit.dueBody", { amount })
    : kind === "rejected" ? (order.payment.rejectionReason ? t("order.deposit.rejectedReason", { reason: order.payment.rejectionReason }) : null)
    : t("order.deposit.reviewBody", { amount });
  return (
    <div className={`jk-deposit-state mt-8 jk-deposit-state--${kind === "confirmed" ? "confirmed" : kind === "rejected" ? "rejected" : "review"}`} role="status" aria-live="polite" data-testid="deposit-state">
      <span className="jk-deposit-state__mark" aria-hidden="true">
        {kind === "confirmed" ? (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        ) : kind === "rejected" ? (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M12 7v6M12 16.5v.5" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="12" cy="12" r="8" />
            <path d="M12 7.5V12l3 2" />
          </svg>
        )}
      </span>
      <div className="min-w-0">
        <p className="text-[16px] font-semibold leading-[1.35] text-jk-ink">{title}</p>
        {body && <p className="mt-1 text-[14px] leading-[1.55] text-jk-body" dir="auto">{body}</p>}
      </div>
    </div>
  );
}

/** The page address the payment QR opens: the server's public address if set, else this site's own. */
const verifyUrl = (cash: NonNullable<Order["payment"]["cash"]>) => cash.url ?? `${window.location.origin}${cash.path}`;

/**
 * Cash at Book Center: the order number, the deposit, the address, the QR
 * the cashier scans (drawn here from the verification address — no outside
 * service) and the typed fallback reference. Never anything secret: the QR
 * only opens the cashier's page, where the payment point's PIN is needed.
 */
function CashQrPanel({ order }: { order: Order }) {
  const { t } = useI18n();
  const cash = order.payment.cash!;
  const [qr, setQr] = useState<string | null>(null);
  const url = verifyUrl(cash);
  useEffect(() => {
    let active = true;
    import("qrcode")
      .then((QR) => QR.toDataURL(url, { errorCorrectionLevel: "M", margin: 4, width: 520, color: { dark: "#101C30", light: "#FFFFFF" } }))
      .then((data) => active && setQr(data))
      .catch(() => active && setQr(null));
    return () => {
      active = false;
    };
  }, [url]);
  const deposit = order.payment.depositRequired ?? order.pricing.deposit ?? null;
  const amount = deposit === null ? "" : `${formatIqd(deposit)} ${t("cart.price.currency")}`;
  return (
    <section className="jk-cash-qr mt-8" aria-labelledby="cash-qr-title" data-testid="cash-qr">
      <h2 id="cash-qr-title" className="jk-label text-jk-ink">
        {t("order.cash.title")}
      </h2>
      <div className="jk-cash-qr__card">
        <div className="jk-cash-qr__code">
          {qr ? (
            <img src={qr} width={260} height={260} alt={t("order.cash.qrAlt", { order: order.id })} data-testid="cash-qr-image" />
          ) : (
            <span className="jk-cash-qr__placeholder" aria-hidden="true" />
          )}
        </div>
        <dl className="jk-cash-qr__facts">
          <div>
            <dt>{t("order.cash.orderLabel")}</dt>
            <dd dir="ltr">#{order.id}</dd>
          </div>
          <div>
            <dt>{t("order.cash.depositLabel")}</dt>
            <dd className="jk-cash-qr__amount">{amount}</dd>
          </div>
          <div>
            <dt>{t("order.cash.reference")}</dt>
            <dd className="jk-cash-qr__ref" dir="ltr" data-testid="cash-reference">
              {cash.reference}
            </dd>
          </div>
        </dl>
        <p className="text-[12.5px] leading-[1.5] text-jk-muted">{t("order.cash.referenceHint")}</p>
      </div>
      <PaymentPointCard />
      <div>
        <p className="jk-label-xs text-jk-muted">{t("order.cash.stepsTitle")}</p>
        <ol className="jk-pay-steps mt-3">
          <li>{t("order.cash.step1")}</li>
          <li>{t("order.cash.step2")}</li>
          <li>{t("order.cash.step3", { amount })}</li>
          <li>{t("order.cash.step4")}</li>
        </ol>
      </div>
      <p className="text-[13px] leading-[1.55] text-jk-muted">
        {t("order.cash.waiting")} {t("order.cash.keep")}
      </p>
    </section>
  );
}

const readDataUrl = (file: File) =>
  new Promise<string>((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });

/** After a rejected Qi Card screenshot: send a new one (the old one stays on record). */
function ReceiptResubmit({ orderId, onDone }: { orderId: string; onDone: (o: Order) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!file) return setError(t("checkout.errors.receipt"));
    if (!(RECEIPT_TYPES as readonly string[]).includes(file.type)) return setError(t("checkout.errors.receiptType"));
    if (file.size > RECEIPT_MAX_BYTES) return setError(t("checkout.errors.receiptSize"));
    setSending(true);
    setError(null);
    try {
      onDone(await resubmitReceipt(orderId, await readDataUrl(file)));
    } catch (err) {
      setError(err instanceof OrderSubmitError && err.serverMessage ? localizeServerMessage(err.serverMessage, i18n) : t("order.resubmit.failed"));
      setSending(false);
    }
  }

  return (
    <form className="jk-pay-details mt-6 flex flex-col gap-5" onSubmit={send} data-testid="receipt-resubmit">
      <p className="jk-label text-jk-ink">{t("order.resubmit.title")}</p>
      <ReceiptPicker file={file} error={error ?? undefined} onFile={(f) => (setFile(f), setError(null))} name="newReceipt" testId="qi-receipt-new" />
      <button type="submit" className="jk-btn-primary w-full sm:w-[320px]" disabled={sending} data-testid="receipt-resubmit-send">
        {sending ? t("order.resubmit.sending") : t("order.resubmit.send")}
        <ArrowRight />
      </button>
    </form>
  );
}

/** Every Qi Card screenshot sent for this order, with its review status. */
function ReceiptHistory({ order }: { order: Order }) {
  const { t, isRtl } = useI18n();
  const date = (iso: string) => new Date(iso).toLocaleString(isRtl ? "ar-IQ-u-nu-latn" : "en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="mt-8" data-testid="receipt-history">
      <p className="jk-label-xs text-jk-muted">{t("order.resubmit.history")}</p>
      <ul className="mt-2">
        {order.payment.receipts!.map((r, i) => (
          <li key={r.id} className="jk-dashed-top flex items-baseline justify-between gap-4 py-2 text-[13.5px]">
            <span className="text-jk-body">
              {i + 1}. {t("order.resubmit.sentAt", { date: date(r.uploadedAt) })}
            </span>
            <span className={r.status === "REJECTED" ? "text-jk-accent" : "text-jk-ink"}>{t(`order.resubmit.status.${r.status}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
