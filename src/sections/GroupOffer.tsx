import LocaleLink from "@/components/LocaleLink";
import { Link } from "react-router-dom";
import Atmosphere from "@/components/Atmosphere";
import Reveal from "@/components/Reveal";
import { formatIqd, GROUP_BASE_PRICE_IQD, GROUP_MINIMUM, INDIVIDUAL_BASE_PRICE_IQD } from "@/features/cart/pricing";
import Ltr from "@/i18n/Ltr";
import { useI18n } from "@/i18n/useI18n";
import { ROUTES } from "@/lib/routes";

const STEPS = ["order", "production", "delivery"] as const;

/**
 * The section after the homepage story: what a senior jacket costs and
 * when it's ready, in this order — the group price (85,000, the largest
 * number on the page), its condition (8+ students, a stitched varsity
 * patch), the delivery journey (Order → Production → Ready, ≈ 1–1.5
 * months, never a date), then the individual price, quietly. Prices come
 * from the pricing rules (features/cart/pricing.ts), never typed here.
 */
export default function GroupOffer() {
  const { t } = useI18n();
  return (
    <section id="offer" className="jk-offer jk-home" aria-labelledby="offer-title" data-testid="group-offer">
      <Atmosphere className="jk-atmos--page absolute inset-0" />
      <div className="jk-offer__inner">
        <Reveal>
          <div className="jk-offer__price">
            <p className="jk-label text-jk-red">{t("offer.eyebrow")}</p>
            <h2 id="offer-title" className="jk-offer__figure">
              <Ltr className="jk-offer__amount">{formatIqd(GROUP_BASE_PRICE_IQD)}</Ltr>
              <span className="jk-offer__currency">{t("cart.price.currency")}</span>
            </h2>
            <p className="jk-offer__per">{t("offer.groupPer")}</p>
            <div className="jk-offer__condition">
              <span className="jk-offer__patch" aria-hidden="true">
                <Ltr className="jk-offer__patch-num">{`${GROUP_MINIMUM}+`}</Ltr>
                <span className="jk-offer__patch-label">{t("offer.badgeLabel")}</span>
              </span>
              <p className="jk-offer__condition-text">{t("offer.groupCondition")}</p>
            </div>
          </div>
        </Reveal>

        <Reveal delayMs={140}>
          <div className="jk-offer__delivery" aria-labelledby="offer-delivery-title">
            <p id="offer-delivery-title" className="jk-label text-jk-muted">
              {t("offer.delivery.title")}
            </p>
            <p className="jk-offer__duration" aria-label={t("offer.delivery.durationAria")}>
              <span aria-hidden="true" className="jk-offer__approx">≈</span>
              {t("offer.delivery.duration")}
            </p>
            <ol className="jk-offer__journey" aria-label={t("offer.delivery.stepsAria")}>
              {STEPS.map((step) => (
                <li key={step} className="jk-offer__stop">
                  <span className="jk-offer__icon" aria-hidden="true">
                    <JourneyIcon step={step} />
                  </span>
                  <span className="jk-offer__stop-name">{t(`offer.delivery.steps.${step}`)}</span>
                </li>
              ))}
            </ol>
            <p className="jk-offer__note">{t("offer.delivery.note")}</p>
          </div>
        </Reveal>

        <Reveal delayMs={220}>
          <div className="jk-offer__foot">
            {/* The second choice: clearly readable, a step below the group price. */}
            <div className="jk-offer__solo" data-testid="offer-individual">
              <p className="jk-offer__solo-label">{t("offer.individual")}</p>
              <p className="jk-offer__solo-figure">
                <Ltr className="jk-offer__solo-amount">{formatIqd(INDIVIDUAL_BASE_PRICE_IQD)}</Ltr>
                <span className="jk-offer__solo-currency">{t("cart.price.currency")}</span>
                <span className="jk-offer__solo-per">{t("offer.individualPer")}</span>
              </p>
            </div>
            <div className="jk-offer__ctas">
              <LocaleLink to={ROUTES.design} className="jk-btn-primary">
                {t("offer.ctaDesign")}
              </LocaleLink>
              <Link to={ROUTES.groups} className="jk-offer__link">
                {t("offer.cta")}
              </Link>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** Small line icons in the site's navy, with a dashed "thread" accent: order slip, needle, parcel. */
function JourneyIcon({ step }: { step: (typeof STEPS)[number] }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (step === "order")
    return (
      <svg viewBox="0 0 24 24" width="22" height="22">
        <path d="M6 3h9l3 3v15H6z" {...common} />
        <path d="M9 10h6M9 14h6M9 18h3" {...common} strokeDasharray="2 2" />
      </svg>
    );
  if (step === "production")
    return (
      <svg viewBox="0 0 24 24" width="22" height="22">
        <path d="M19 5 7 17" {...common} />
        <ellipse cx="17.6" cy="6.4" rx="0.8" ry="1.6" transform="rotate(45 17.6 6.4)" {...common} />
        <path d="M7 17c-2 1-3 3-1 4s4-1 6-3 4-2 6 0" {...common} strokeDasharray="2 2" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" width="22" height="22">
      <path d="M3 8l9-4 9 4v9l-9 4-9-4z" {...common} />
      <path d="M3 8l9 4 9-4M12 12v9" {...common} />
      <path d="M7.5 6l9 4" {...common} strokeDasharray="2 2" />
    </svg>
  );
}
