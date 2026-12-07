import { useEffect, useId, useRef, useState } from "react";
import { PAYMENT_POINT, RECEIPT_TYPES } from "@/features/cart/payment";
import { useI18n } from "@/i18n/useI18n";

/**
 * Pieces shared by checkout and the order page: the payment point's card
 * and the transfer-screenshot picker (checkout, and a new screenshot after
 * a rejected one).
 */

const ICON = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" {...ICON} />
      <circle cx="12" cy="10" r="2.3" {...ICON} />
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

/** Book Center: name and address (the address is worded in checkout.pay.cash.address). */
export function PaymentPointCard() {
  const { t } = useI18n();
  return (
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
  );
}

/**
 * The transfer screenshot: a hidden file input behind a button, with a
 * preview of the chosen image. `error` is an already-worded message.
 */
export function ReceiptPicker({
  file,
  error,
  hint,
  onFile,
  name = "receipt",
  testId = "qi-receipt",
}: {
  file: File | null;
  error?: string;
  hint?: string;
  onFile: (f: File | null) => void;
  name?: string;
  testId?: string;
}) {
  const { t } = useI18n();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="flex flex-col gap-2">
      <span id={`${id}-label`} className="jk-label text-jk-ink" style={{ fontSize: 10 }}>
        {t("checkout.pay.qi.upload")}
      </span>
      <input
        ref={input}
        name={name}
        type="file"
        accept={RECEIPT_TYPES.join(",")}
        className="sr-only"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-message`}
        aria-invalid={error ? true : undefined}
        data-testid={testId}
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
          {file ? (
            <p className="truncate text-[14px] text-jk-ink" dir="auto">
              {file.name}
            </p>
          ) : null}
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
      <p id={`${id}-message`} className={`text-[13px] leading-[1.5] ${error ? "text-jk-accent" : "text-jk-muted"}`}>
        {error ?? hint ?? t("checkout.pay.qi.review")}
      </p>
    </div>
  );
}
