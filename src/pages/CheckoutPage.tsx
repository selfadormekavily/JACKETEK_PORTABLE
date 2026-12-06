import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { CheckoutProgress, ProductStage, Receipt } from "@/features/cart/components/editorial";
import { ArrowRight, DepositRows, Field, PageShell, PageTitle, Price, PriceRows, SectionTitle } from "@/features/cart/components/ui";
import { useCart } from "@/features/cart/context";
import { buildOrder, cartTotals, checkoutAmounts, type OrderRequest } from "@/features/cart/order";
import { OrderSubmitError, submitOrder } from "@/features/cart/orderService";
import {
  formatCashCode,
  isCompleteCashCode,
  PAYMENT_POINT,
  QI_CARD_WALLET,
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  type PaymentMethod,
} from "@/features/cart/payment";
import { formatIqd, type OrderAmounts } from "@/features/cart/pricing";
import type { CartItem } from "@/features/cart/types";
import Ltr from "@/i18n/Ltr";
import { localizeServerMessage } from "@/i18n/serverErrors";
import { Trans } from "@/i18n/Trans";
import { useCatalogNames } from "@/i18n/useCatalogNames";
import { useDocumentTitle, useI18n } from "@/i18n/useI18n";
import { ROUTES } from "@/lib/routes";
import { CITIES, cityValue } from "@/features/cart/cities";

type Form = {
  fullName: string;
  phone: string;
  phoneAlt: string;
  city: string;
  area: string;
  address: string;
  notes: string;
  payment: PaymentMethod | null;
  /** Cash: the code from the payment point, formatted 123-456-789 as typed. */
  code: string;
};
type FieldName = keyof Form | "receipt";

/** Validation problems, as message ids (worded at render, in the current language). */
type ErrorId =
  | "cartEmpty"
  | "fullName"
  | "phoneRequired"
  | "phoneInvalid"
  | "phoneAltRequired"
  | "phoneAltInvalid"
  | "phoneAltSame"
  | "city"
  | "area"
  | "address"
  | "payment"
  | "cashCode"
  | "receipt"
  | "receiptType"
  | "receiptSize";
type Errors = Partial<Record<FieldName | "cart", ErrorId>>;

/** Why placing the order failed (worded at render). */
type SubmitError = { kind: "network" } | { kind: "server"; message: string } | { kind: "notPlaced" } | { kind: "generic" };

const EMPTY: Form = { fullName: "", phone: "", phoneAlt: "", city: "", area: "", address: "", notes: "", payment: null, code: "" };

/**
 * A phone number in E.164, or null: Iraqi numbers may be typed locally
 * (07X…), others with their +country code — the same rule the server applies.
 */
const phoneE164 = (v: string) => {
  const parsed = parsePhoneNumberFromString(v.trim(), "IQ");
  return parsed?.isValid() ? parsed.number : null;
};

function receiptProblem(file: File | null): ErrorId | null {
  if (!file) return "receipt";
  if (!(RECEIPT_TYPES as readonly string[]).includes(file.type)) return "receiptType";
  if (file.size > RECEIPT_MAX_BYTES) return "receiptSize";
  return null;
}

function validate(form: Form, receipt: File | null, items: CartItem[]): Errors {
  const e: Errors = {};
  if (items.length === 0) e.cart = "cartEmpty";
  if (form.fullName.trim().length < 2) e.fullName = "fullName";
  const phone = phoneE164(form.phone);
  if (!form.phone.trim()) e.phone = "phoneRequired";
  else if (!phone) e.phone = "phoneInvalid";
  const alt = phoneE164(form.phoneAlt);
  if (!form.phoneAlt.trim()) e.phoneAlt = "phoneAltRequired";
  else if (!alt) e.phoneAlt = "phoneAltInvalid";
  else if (phone && alt === phone) e.phoneAlt = "phoneAltSame";
  if (!form.city.trim()) e.city = "city";
  if (!form.area.trim()) e.area = "area";
  if (form.address.trim().length < 5) e.address = "address";
  if (!form.payment) e.payment = "payment";
  else if (form.payment === "CASH_PAYMENT_POINT" && !isCompleteCashCode(form.code)) e.code = "cashCode";
  else if (form.payment === "QI_CARD_TRANSFER") {
    const problem = receiptProblem(receipt);
    if (problem) e.receipt = problem;
  }
  return e;
}

const ORDER: FieldName[] = ["fullName", "phone", "phoneAlt", "city", "area", "address", "payment", "code", "receipt"];

const readDataUrl = (file: File) =>
  new Promise<string>((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });

/**
 * /checkout — contact, delivery, the 50 % deposit, then how it's paid
 * (cash at Book Center with a one-time code, or a Qi Card transfer with
 * its screenshot), with the order summary beside it (desktop) or folded
 * above it with a sticky total (phones). Errors appear inline after the
 * first attempt. The server recomputes every amount and checks the code.
 */
export default function CheckoutPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const { items, clear } = useCart();
  const navigate = useNavigate();
  const [form, setForm] = useState<Form>(EMPTY);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const totals = cartTotals(items);
  const amounts = checkoutAmounts(items);
  const errorIds = attempted ? validate(form, receipt, items) : {};
  const errors: Partial<Record<FieldName, string>> = {};
  for (const name of ORDER) {
    const id = errorIds[name];
    if (id) errors[name] = t(`checkout.errors.${id}`);
  }
  useDocumentTitle("meta.title.checkout");

  const set = (name: keyof Form) => (value: string) => setForm((f) => ({ ...f, [name]: value }));
  const text = (name: Exclude<keyof Form, "payment" | "code">) => ({
    name,
    value: form[name],
    error: errors[name],
    onChange: (e: { target: { value: string } }) => set(name)(e.target.value),
  });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setAttempted(true);
    setSubmitError(null);
    const found = validate(form, receipt, items);
    const first = ORDER.find((name) => found[name]);
    if (found.cart || first) {
      // Take the customer to the first thing to fix.
      const el = formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`);
      el?.focus();
      return;
    }
    setSubmitting(true);
    try {
      // A suggested city picked in Arabic is sent as its usual (English) name.
      const delivery = { ...form, city: cityValue(form.city, (key) => t(`checkout.cities.${key}`)) };
      const payment: OrderRequest["payment"] =
        form.payment === "CASH_PAYMENT_POINT"
          ? { method: "CASH_PAYMENT_POINT", code: formatCashCode(form.code) }
          : { method: "QI_CARD_TRANSFER", receipt: { dataUrl: await readDataUrl(receipt!) } };
      const order = buildOrder(items, form, delivery, payment);
      // The server assigns the order its ID, date and every amount, and checks the deposit.
      const placed = await submitOrder(order);
      clear();
      navigate(`${ROUTES.order}/${placed.id}`, { state: { order: placed } });
    } catch (err) {
      setSubmitError(
        err instanceof OrderSubmitError
          ? err.reason === "network"
            ? { kind: "network" }
            : err.serverMessage
              ? { kind: "server", message: err.serverMessage }
              : { kind: "notPlaced" }
          : { kind: "generic" }
      );
      setSubmitting(false);
    }
  }

  const submitMessage =
    submitError === null
      ? null
      : submitError.kind === "server"
        ? localizeServerMessage(submitError.message, i18n)
        : t(`checkout.errors.${submitError.kind}`);

  return (
    <PageShell>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <PageTitle eyebrow={t("checkout.eyebrow")}>{t("checkout.title")}</PageTitle>
        {items.length > 0 && <CheckoutProgress current={1} />}
      </div>

      {items.length === 0 ? (
        <div className="mt-12 max-w-[440px]">
          <p className="jk-body">{t("checkout.empty.body")}</p>
          <Link to={ROUTES.design} className="jk-btn-primary mt-8 w-full sm:w-[320px]">
            {t("checkout.empty.cta")}
            <ArrowRight />
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-10 lg:mt-14 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
          {/* Phones: the summary folds away above the form. */}
          <details className="group border-y border-[rgb(var(--t-head)/.22)] lg:hidden">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
              <span className="jk-label text-jk-ink">
                {t("checkout.summaryToggle")}
                <span className="ms-3 inline-block transition-transform duration-200 group-open:rotate-180" aria-hidden="true">
                  ▾
                </span>
              </span>
              <span className="text-[15px] font-medium text-jk-ink">
                <Price amount={totals.total} />
              </span>
            </summary>
            <div className="pb-5">
              <OrderSummary items={items} totals={totals} />
            </div>
          </details>

          <form ref={formRef} id="checkout-form" noValidate onSubmit={onSubmit} className="flex min-w-0 flex-col gap-12">
            <fieldset className="jk-form-panel flex flex-col gap-5">
              <legend className="mb-5">
                <SectionTitle index="01">{t("checkout.steps.contact")}</SectionTitle>
              </legend>
              <Field label={t("checkout.fields.fullName")} autoComplete="name" {...text("fullName")} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label={t("checkout.fields.phone")}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  placeholder={t("checkout.fields.phonePlaceholder")}
                  hint={errors.phone ? undefined : t("checkout.fields.phoneHint")}
                  {...text("phone")}
                />
                <Field
                  label={t("checkout.fields.phoneAlt")}
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  dir="ltr"
                  placeholder={t("checkout.fields.phonePlaceholder")}
                  hint={errors.phoneAlt ? undefined : t("checkout.fields.phoneAltHint")}
                  {...text("phoneAlt")}
                />
              </div>
            </fieldset>

            <fieldset className="jk-form-panel flex flex-col gap-5">
              <legend className="mb-5">
                <SectionTitle index="02">{t("checkout.steps.delivery")}</SectionTitle>
              </legend>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t("checkout.fields.city")} list="jk-cities" autoComplete="address-level2" {...text("city")} />
                <Field
                  label={t("checkout.fields.area")}
                  placeholder={t("checkout.fields.areaPlaceholder")}
                  autoComplete="address-level3"
                  {...text("area")}
                />
              </div>
              <datalist id="jk-cities">
                {CITIES.map((c) => (
                  <option key={c.key} value={t(`checkout.cities.${c.key}`)} />
                ))}
              </datalist>
              <Field
                label={t("checkout.fields.address")}
                multiline
                placeholder={t("checkout.fields.addressPlaceholder")}
                autoComplete="street-address"
                {...text("address")}
              />
              <Field
                label={t("checkout.fields.notes")}
                optional
                multiline
                placeholder={t("checkout.fields.notesPlaceholder")}
                {...text("notes")}
              />
            </fieldset>

            {amounts && (
              <section className="jk-form-panel" aria-labelledby="deposit-title" data-testid="deposit-panel">
                <div className="mb-5">
                  <SectionTitle index="03">{t("checkout.steps.deposit")}</SectionTitle>
                </div>
                <h2 id="deposit-title" className="jk-headline text-[clamp(24px,3.2vw,32px)] leading-[1.1] text-jk-ink">
                  {t("checkout.deposit.title")}
                </h2>
                <p className="jk-body mt-3 text-[15px]">{t("checkout.deposit.body")}</p>
                <div className="mt-5">
                  <DepositRows total={amounts.total} deposit={amounts.deposit} remaining={amounts.remaining} />
                </div>
              </section>
            )}

            <fieldset className="jk-form-panel min-w-0" aria-describedby={errors.payment ? "payment-message" : undefined}>
              <legend className="mb-5">
                <SectionTitle index="04">{t("checkout.steps.payment")}</SectionTitle>
              </legend>
              <div role="radiogroup" aria-label={t("checkout.pay.aria")} className="grid gap-3 sm:grid-cols-2">
                <PaymentOption
                  value="CASH_PAYMENT_POINT"
                  label={t("checkout.pay.cash.label")}
                  detail={t("checkout.pay.cash.detail")}
                  icon={<CashIcon />}
                  selected={form.payment === "CASH_PAYMENT_POINT"}
                  invalid={Boolean(errors.payment)}
                  onSelect={() => setForm((f) => ({ ...f, payment: "CASH_PAYMENT_POINT" }))}
                />
                <PaymentOption
                  value="QI_CARD_TRANSFER"
                  label={t("checkout.pay.qi.label")}
                  detail={t("checkout.pay.qi.detail")}
                  icon={<CardIcon />}
                  selected={form.payment === "QI_CARD_TRANSFER"}
                  invalid={Boolean(errors.payment)}
                  onSelect={() => setForm((f) => ({ ...f, payment: "QI_CARD_TRANSFER" }))}
                />
              </div>
              {errors.payment && (
                <p id="payment-message" className="mt-3 text-[13px] leading-[1.5] text-jk-accent">
                  {errors.payment}
                </p>
              )}
              {form.payment === "CASH_PAYMENT_POINT" && amounts && (
                <CashDetails amounts={amounts} code={form.code} error={errors.code} onCode={(v) => set("code")(formatCashCode(v))} />
              )}
              {form.payment === "QI_CARD_TRANSFER" && amounts && (
                <QiDetails amounts={amounts} file={receipt} error={errors.receipt} onFile={setReceipt} />
              )}
            </fieldset>

            <div className="hidden lg:block">
              <PlaceOrder submitting={submitting} />
            </div>
            {submitMessage && (
              <p role="alert" className="-mt-6 text-[13px] text-jk-accent">
                {submitMessage}
              </p>
            )}
          </form>

          <aside aria-label={t("cart.summary.title")} className="hidden lg:sticky lg:top-[108px] lg:block lg:self-start">
            <Receipt title={t("cart.summary.title")}>
              <OrderSummary items={items} totals={totals} />
              {amounts && (
                <div className="mt-2">
                  <DepositRows total={amounts.total} deposit={amounts.deposit} remaining={amounts.remaining} />
                </div>
              )}
            </Receipt>
          </aside>
        </div>
      )}

      {/* Phones and tablets: room under the last section, so it clears the sticky bar below. */}
      <div aria-hidden="true" className="h-16 lg:hidden" />

      {/* Phones: the deposit due now and the button stay in reach. */}
      {items.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[rgb(var(--t-head)/.14)] bg-jk-paper px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:hidden">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <span className="jk-label text-jk-muted">{t("checkout.deposit.now")}</span>
            <span className="text-[16px] font-medium text-jk-crimson">
              <Price amount={amounts?.deposit ?? null} />
            </span>
          </div>
          <PlaceOrder submitting={submitting} />
        </div>
      )}
    </PageShell>
  );
}

function PlaceOrder({ submitting }: { submitting: boolean }) {
  const { t } = useI18n();
  return (
    <button type="submit" form="checkout-form" disabled={submitting} className="jk-btn-primary w-full lg:w-[320px]">
      {submitting ? t("checkout.placingOrder") : t("checkout.placeOrder")}
      <ArrowRight />
    </button>
  );
}

/** A radio card: hairline box; selected = raised cream with an inset Crimson border. */
function PaymentOption({
  value,
  label,
  detail,
  icon,
  selected,
  invalid,
  onSelect,
}: {
  value: PaymentMethod;
  label: string;
  detail: string;
  icon: ReactNode;
  selected: boolean;
  invalid: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={`jk-pay-option flex min-h-[84px] cursor-pointer items-center gap-4 border px-4 py-4 ${
        selected
          ? "is-selected border-transparent bg-jk-raised"
          : `${invalid ? "border-jk-accent" : "border-[rgb(var(--t-head)/.22)]"} bg-jk-raised/40 hover:bg-jk-raised`
      }`}
      data-testid={`pay-${value}`}
    >
      <input type="radio" name="payment" value={value} checked={selected} onChange={onSelect} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border ${selected ? "border-jk-accent" : "border-[rgb(var(--t-head)/.35)]"} peer-focus-visible:outline peer-focus-visible:outline-[1.5px] peer-focus-visible:outline-offset-[3px] peer-focus-visible:outline-jk-accent`}
      >
        {selected && <span className="block h-2 w-2 rounded-full bg-jk-accent" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="jk-label block text-jk-ink">{label}</span>
        <span className="mt-1 block text-[13px] leading-[1.4] text-jk-muted">{detail}</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-jk-crimson">
        {icon}
      </span>
    </label>
  );
}

const amountText = (amount: number, currency: string) => `${formatIqd(amount)} ${currency}`;

/** Cash at the payment point: where, how, and the code from the cashier. */
function CashDetails({ amounts, code, error, onCode }: { amounts: OrderAmounts; code: string; error?: string; onCode: (v: string) => void }) {
  const { t } = useI18n();
  const amount = amountText(amounts.deposit, t("cart.price.currency"));
  return (
    <div className="jk-pay-details mt-6 flex flex-col gap-6" data-testid="cash-details">
      <div className="jk-pay-place">
        <span className="jk-pay-place__pin" aria-hidden="true">
          <PinIcon />
        </span>
        <div className="min-w-0">
          <p className="jk-label-xs text-jk-muted">{t("checkout.pay.cash.point")}</p>
          <p className="jk-latin mt-1 text-[18px] font-semibold uppercase tracking-[0.12em] text-jk-ink" dir="ltr">
            {PAYMENT_POINT.name}
          </p>
          <p className="mt-1 text-[14px] leading-[1.55] text-jk-body">{t("checkout.pay.cash.address")}</p>
        </div>
      </div>
      <div>
        <p className="jk-label-xs text-jk-muted">{t("checkout.pay.cash.stepsTitle")}</p>
        <ol className="jk-pay-steps mt-3">
          <li>{t("checkout.pay.cash.step1")}</li>
          <li>{t("checkout.pay.cash.step2", { amount })}</li>
          <li>{t("checkout.pay.cash.step3")}</li>
          <li>{t("checkout.pay.cash.step4")}</li>
        </ol>
      </div>
      <div className="max-w-[320px]">
        <Field
          name="code"
          label={t("checkout.pay.cash.codeLabel")}
          inputMode="numeric"
          autoComplete="one-time-code"
          dir="ltr"
          maxLength={11}
          placeholder={t("checkout.pay.cash.codePlaceholder")}
          hint={error ? undefined : t("checkout.pay.cash.codeHint")}
          error={error}
          value={code}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onCode(e.target.value)}
          data-testid="cash-code"
          style={{ letterSpacing: "0.14em", fontVariantNumeric: "tabular-nums" }}
        />
      </div>
    </div>
  );
}

/** Qi Card: the wallet number (copyable), the amount, and the screenshot upload. */
function QiDetails({ amounts, file, error, onFile }: { amounts: OrderAmounts; file: File | null; error?: string; onFile: (f: File | null) => void }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const amount = amountText(amounts.deposit, t("cart.price.currency"));

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(QI_CARD_WALLET);
      setCopied(true);
    } catch {
      // Older browsers: select the number so it can be copied by hand.
      const el = document.getElementById("qi-wallet");
      const range = document.createRange();
      if (el) {
        range.selectNodeContents(el);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      }
    }
  };

  return (
    <div className="jk-pay-details mt-6 flex flex-col gap-6" data-testid="qi-details">
      <div className="jk-pay-wallet">
        <div className="min-w-0">
          <p className="jk-label-xs text-jk-muted">{t("checkout.pay.qi.wallet")}</p>
          <p id="qi-wallet" className="jk-pay-wallet__number" dir="ltr">
            {QI_CARD_WALLET.replace(/(\d{4})(\d{3})(\d{3})/, "$1 $2 $3")}
          </p>
        </div>
        <button type="button" onClick={copy} className="jk-pay-copy" aria-label={t("checkout.pay.qi.copyAria")} data-testid="qi-copy">
          <CopyIcon />
          <span aria-live="polite">{copied ? t("checkout.pay.qi.copied") : t("checkout.pay.qi.copy")}</span>
        </button>
      </div>
      <p className="text-[15px] leading-[1.55] text-jk-body">{t("checkout.pay.qi.instructions", { amount })}</p>

      <div className="flex flex-col gap-2">
        <span id="receipt-label" className="jk-label text-jk-ink" style={{ fontSize: 10 }}>
          {t("checkout.pay.qi.upload")}
        </span>
        <input
          ref={input}
          name="receipt"
          type="file"
          accept={RECEIPT_TYPES.join(",")}
          className="sr-only"
          aria-labelledby="receipt-label"
          aria-describedby="receipt-message"
          aria-invalid={error ? true : undefined}
          data-testid="qi-receipt"
          onChange={(e) => {
            onFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        <div className={`jk-pay-upload ${error ? "is-invalid" : ""} ${file ? "has-file" : ""}`}>
          {preview ? (
            <img src={preview} alt="" className="jk-pay-upload__thumb" />
          ) : (
            <span className="jk-pay-upload__icon" aria-hidden="true">
              <UploadIcon />
            </span>
          )}
          <div className="min-w-0 flex-1">
            {file ? <p className="truncate text-[14px] text-jk-ink" dir="auto">{file.name}</p> : null}
            <p className="text-[12.5px] text-jk-muted">{t("checkout.pay.qi.formats")}</p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button type="button" className="jk-pay-copy" onClick={() => input.current?.click()}>
              {file ? t("checkout.pay.qi.replace") : t("checkout.pay.qi.choose")}
            </button>
            {file && (
              <button type="button" className="jk-label jk-link text-jk-muted" style={{ fontSize: 10 }} onClick={() => onFile(null)}>
                {t("checkout.pay.qi.remove")}
              </button>
            )}
          </div>
        </div>
        <p id="receipt-message" className={`text-[13px] leading-[1.5] ${error ? "text-jk-accent" : "text-jk-muted"}`}>
          {error ?? t("checkout.pay.qi.review")}
        </p>
      </div>
    </div>
  );
}

/** Product · size · quantity per jacket, then the totals. */
function OrderSummary({
  items,
  totals,
}: {
  items: CartItem[];
  totals: { subtotal: number | null; delivery: number | null; total: number | null };
}) {
  const names = useCatalogNames();
  return (
    <>
      <ul className="jk-receipt__items">
        {items.map((item) => (
          <li key={item.id} className="jk-receipt__item">
            <ProductStage src={item.preview} size="sm" className="h-[76px] w-[64px] shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="jk-cart-product text-[13px] font-medium uppercase tracking-[0.13em] text-jk-ink">
                {names.product(item.productName)}
              </p>
              <p className="mt-1 text-[13px] text-jk-muted">
                <Trans
                  k="cart.summary.line"
                  vars={{ size: item.config.size ?? "—", quantity: item.quantity }}
                  tags={{ size: (c) => <Ltr>{c}</Ltr> }}
                />
              </p>
            </div>
            <p className="text-[13px] text-jk-ink">
              <Price amount={item.unitPrice === null ? null : item.unitPrice * item.quantity} />
            </p>
          </li>
        ))}
      </ul>
      <PriceRows {...totals} />
    </>
  );
}

// Small line icons in the payment cards (currentColor).
const ICON = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
function CashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26">
      <rect x="2.5" y="6" width="19" height="12" rx="1.5" {...ICON} />
      <circle cx="12" cy="12" r="2.6" {...ICON} />
      <path d="M6 9.5v5M18 9.5v5" {...ICON} strokeDasharray="1.5 1.5" />
    </svg>
  );
}
function CardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26">
      <rect x="2.5" y="5" width="19" height="14" rx="2" {...ICON} />
      <path d="M2.5 9.5h19" {...ICON} />
      <path d="M6 15h4" {...ICON} strokeDasharray="1.5 1.5" />
    </svg>
  );
}
function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" {...ICON} />
      <circle cx="12" cy="10" r="2.3" {...ICON} />
    </svg>
  );
}
function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" {...ICON} />
      <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" {...ICON} />
    </svg>
  );
}
function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22">
      <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" {...ICON} />
      <path d="M4.5 14.5v4a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-4" {...ICON} strokeDasharray="2 2" />
    </svg>
  );
}
