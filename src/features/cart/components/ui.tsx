import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import Atmosphere from "@/components/Atmosphere";
import Nav from "@/components/Nav";
import Ltr from "@/i18n/Ltr";
import { useI18n } from "@/i18n/useI18n";
import { useCatalogNames } from "@/i18n/useCatalogNames";
import { getPlacement } from "@/features/configurator/model/catalog";
import { formatIqd, orderAmounts, type JacketPrice } from "../pricing";
import { MAX_QUANTITY } from "../types";

/**
 * Building blocks for the cart, checkout and confirmation pages, in the
 * site's own design (tokens, labels, hairlines and dashed rules from
 * styles/index.css — no new styles).
 */

/** A plain page: the nav's light fill over the cream room. */
export function PageShell({ children }: { children: ReactNode }) {
  return (
    <>
      <Nav variant="page" />
      <main className="relative min-h-screen">
        <Atmosphere className="jk-atmos--page fixed inset-0" />
        <div className="relative mx-auto w-full max-w-[1240px] px-5 pb-28 pt-[96px] md:px-14 md:pb-24 md:pt-[124px]">
          {children}
        </div>
      </main>
    </>
  );
}

/** The buttons' arrow (18px), as on the homepage CTA. */
export function ArrowRight() {
  return (
    <svg aria-hidden="true" className="jk-arrow shrink-0" width={18} height={18} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9 H15 M10 4 L15 9 L10 14" />
    </svg>
  );
}

/**
 * Page title: the product-title style ("YOUR CART", "CHECKOUT").
 * `fit`: for a customer's own words (a group's name) — a little smaller,
 * and long names wrap anywhere instead of running off a phone screen.
 */
export function PageTitle({ eyebrow, children, fit = false }: { eyebrow?: string; children: ReactNode; fit?: boolean }) {
  return (
    <div>
      {eyebrow && (
        <p className="jk-label flex items-center gap-4 text-jk-ink">
          {eyebrow}
          <span aria-hidden="true" className="block h-px w-[50px] bg-jk-rule" />
        </p>
      )}
      <h1 className={`jk-display mt-4 text-jk-ink ${fit ? "whitespace-normal text-[clamp(40px,7vw,88px)] leading-[0.92] [overflow-wrap:anywhere]" : "text-[clamp(52px,9vw,96px)]"}`}>
        {children}
      </h1>
    </div>
  );
}

/** A section heading inside a form or summary ("CONTACT", "DELIVERY"…). */
export function SectionTitle({ index, children }: { index?: string; children: ReactNode }) {
  return (
    <h2 className="jk-label flex items-center gap-3 text-jk-ink">
      {index && <span className="text-jk-numeral">{index}</span>}
      {children}
    </h2>
  );
}

/** Label / value rows ("Size · XL") in compact type. */
export function DesignRows({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {rows.map(({ label, value }) => (
        <div key={label} className="contents">
          <dt className="jk-label-xs leading-[22px] text-jk-muted">{label}</dt>
          <dd className="text-[13px] leading-[22px] text-jk-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A price in the current language: "100,000 IQD" in English, "100,000 د.ع"
 * in Arabic (Western digits, isolated left-to-right; the currency follows
 * in the reading direction), or "To be confirmed". `sign` prefixes a "+".
 */
export function Price({ amount, sign = false }: { amount: number | null; sign?: boolean }) {
  const { t } = useI18n();
  if (amount === null) return <>{t("cart.price.tbc")}</>;
  return (
    <span className="whitespace-nowrap">
      <Ltr>
        {sign ? "+" : ""}
        {formatIqd(amount)}
      </Ltr>{" "}
      {t("cart.price.currency")}
    </span>
  );
}

/** "−  1  +" with 44px touch targets (in RTL the row reads "+  1  −"). */
export function QuantityStepper({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
}) {
  const { t } = useI18n();
  const cell = "grid h-11 w-11 place-items-center text-[18px] leading-none text-jk-ink transition-colors duration-200 hover:bg-jk-raised disabled:text-jk-muted/40 disabled:hover:bg-transparent";
  return (
    <div role="group" aria-label={label} className="jk-stepper inline-flex items-center">
      <button type="button" className={cell} aria-label={t("cart.stepper.decrease")} disabled={value <= 1} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span aria-live="polite" className="jk-label w-10 text-center text-jk-ink">
        {value}
      </span>
      <button
        type="button"
        className={cell}
        aria-label={t("cart.stepper.increase")}
        disabled={value >= MAX_QUANTITY}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

/**
 * One jacket's price, line by line: the base (individual or group), each
 * used surcharged embroidery zone by its customer-facing name, and the
 * jacket's total — straight from the pricing rules (cart/pricing.ts).
 */
export function PriceBreakdown({ price, className = "", withDelivery = false }: { price: JacketPrice; className?: string; withDelivery?: boolean }) {
  const { t } = useI18n();
  // One jacket ordered on its own: + the delivery fee = the order, and its 50 % deposit.
  const order = withDelivery ? orderAmounts(price.unitPrice) : null;
  const names = useCatalogNames();
  const row = "flex items-baseline justify-between gap-4 py-2";
  return (
    <dl aria-label={t("cart.price.breakdownAria")} className={`jk-price-breakdown ${className}`} data-testid="price-breakdown">
      <div className={row}>
        <dt className="text-[13px] text-jk-muted">{t(price.basis === "group" ? "cart.price.groupBase" : "cart.price.base")}</dt>
        <dd className="text-[13px] text-jk-ink">
          <Price amount={price.base} />
        </dd>
      </div>
      {price.surcharges.map((s) => {
        const zone = getPlacement(s.placement);
        return (
          <div key={s.placement} className={row} data-testid={`surcharge-${s.placement}`}>
            <dt className="text-[13px] text-jk-muted">{t("cart.price.zoneSurcharge", { zone: names.placement(zone.id, zone.name) })}</dt>
            <dd className="text-[13px] text-jk-ink">
              <Price amount={s.amount} sign />
            </dd>
          </div>
        );
      })}
      <div className={`${row} border-t border-jk-rule`}>
        <dt className="jk-label text-jk-ink">{t("cart.price.jacketTotal")}</dt>
        <dd className="text-[15px] font-medium text-jk-ink" data-testid="jacket-total">
          <Price amount={price.unitPrice} />
        </dd>
      </div>
      {order && (
        <>
          <div className={row} data-testid="review-delivery">
            <dt className="text-[13px] text-jk-muted">{t("cart.price.delivery")}</dt>
            <dd className="text-[13px] text-jk-ink">
              <Price amount={order.delivery} sign />
            </dd>
          </div>
          <div className={`${row} border-t border-jk-rule`}>
            <dt className="jk-label text-jk-ink">{t("cart.price.orderTotal")}</dt>
            <dd className="text-[15px] font-medium text-jk-ink" data-testid="review-order-total">
              <Price amount={order.total} />
            </dd>
          </div>
          <div className={row}>
            <dt className="text-[13px] text-jk-muted">{t("checkout.deposit.now")}</dt>
            <dd className="text-[13px] font-medium text-jk-crimson">
              <Price amount={order.deposit} />
            </dd>
          </div>
        </>
      )}
    </dl>
  );
}

/** SUBTOTAL / DELIVERY / TOTAL. */
export function PriceRows({
  subtotal,
  delivery,
  total,
}: {
  subtotal: number | null;
  delivery: number | null;
  total: number | null;
}) {
  const { t } = useI18n();
  const row = "flex items-baseline justify-between gap-4 py-3";
  return (
    <dl>
      <div className={`${row} jk-dashed-top`}>
        <dt className="jk-label text-jk-muted">{t("cart.price.subtotal")}</dt>
        <dd className="text-[14px] text-jk-ink">
          <Price amount={subtotal} />
        </dd>
      </div>
      <div className={`${row} jk-dashed-top`}>
        <dt className="jk-label text-jk-muted">{t("cart.price.delivery")}</dt>
        <dd className="text-[14px] text-jk-ink">
          <Price amount={delivery} />
        </dd>
      </div>
      <div className={`${row} border-t border-jk-rule`}>
        <dt className="jk-label text-jk-ink">{t("cart.price.total")}</dt>
        <dd className="jk-price-total text-[20px] font-medium tracking-[-0.01em] text-jk-ink">
          <Price amount={total} />
        </dd>
      </div>
    </dl>
  );
}

/**
 * The 50 % deposit split: order total, the deposit due now (the emphasised
 * figure) and what remains for delivery. Amounts come from orderAmounts().
 */
export function DepositRows({ total, deposit, remaining }: { total: number; deposit: number; remaining: number }) {
  const { t } = useI18n();
  const row = "flex items-baseline justify-between gap-4 py-3";
  return (
    <dl className="jk-deposit-rows" data-testid="deposit-rows">
      <div className={`${row} jk-dashed-top`}>
        <dt className="jk-label text-jk-muted">{t("checkout.deposit.total")}</dt>
        <dd className="text-[15px] text-jk-ink">
          <Price amount={total} />
        </dd>
      </div>
      <div className={`${row} jk-deposit-rows__now border-t border-jk-rule`}>
        <dt className="jk-label text-jk-ink">{t("checkout.deposit.now")}</dt>
        <dd className="jk-price-total text-[22px] font-medium tracking-[-0.01em] text-jk-crimson">
          <Price amount={deposit} />
        </dd>
      </div>
      <div className={`${row} jk-dashed-top`}>
        <dt className="jk-label text-jk-muted">
          {t("checkout.deposit.remaining")}
          <span className="ms-2 normal-case tracking-normal text-jk-muted/80">· {t("checkout.deposit.remainingHint")}</span>
        </dt>
        <dd className="text-[15px] text-jk-ink">
          <Price amount={remaining} />
        </dd>
      </div>
    </dl>
  );
}

type FieldProps = {
  label: string;
  error?: string;
  optional?: boolean;
  multiline?: boolean;
  hint?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement & HTMLTextAreaElement>, "className">;

/**
 * A labelled text field: square, hairline-bordered (as the segmented
 * controls), 52px tall; ink border on focus; the error in crimson
 * beneath it (inline, announced, linked to the field).
 */
export function Field({ label, error, optional = false, multiline = false, hint, id, ...input }: FieldProps) {
  const { t } = useI18n();
  const autoId = useId();
  const fieldId = id ?? autoId;
  const messageId = `${fieldId}-message`;
  const box = `w-full border bg-jk-raised/70 px-4 text-[16px] text-jk-ink outline-none transition-colors duration-200 placeholder:text-jk-muted/60 focus:border-jk-ink focus:bg-jk-raised ${
    error ? "border-jk-accent" : "border-[rgb(var(--t-head)/.22)]"
  }`;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={fieldId} className="jk-label flex justify-between text-jk-ink" style={{ fontSize: 10 }}>
        {label}
        {optional && <span className="text-jk-muted">{t("common.optional")}</span>}
      </label>
      {multiline ? (
        <textarea
          id={fieldId}
          rows={3}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={`${box} min-h-[96px] resize-y py-3 leading-[1.5]`}
          {...input}
        />
      ) : (
        <input
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={`${box} h-[52px]`}
          {...input}
        />
      )}
      {(error || hint) && (
        <p id={messageId} className={`text-[13px] leading-[1.5] ${error ? "text-jk-accent" : "text-jk-muted"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
