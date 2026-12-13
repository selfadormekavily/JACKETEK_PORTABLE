import { Link } from "react-router-dom";
import Nav from "@/components/Nav";
import SiteFooter from "@/components/SiteFooter";
import { Inline } from "@/content/Inline";
import { fill } from "@/content/facts";
import { PAGE_META } from "@/content/meta";
import { AR } from "@/content/pages/ar";
import { EN } from "@/content/pages/en";
import type { Block, PageCopy } from "@/content/types";
import { formatMeasure, MEASUREMENTS, measurementCm } from "@/features/sizing/measurements";
import { SIZE_CODES, SIZE_SYSTEM } from "@/features/sizing/recommend";
import Ltr from "@/i18n/Ltr";
import { useI18n } from "@/i18n/useI18n";
import { breadcrumbTrail, pathFor, type PageId } from "@/seo/routes";
import "@/styles/content.css";

type ContentId = Exclude<PageId, "home" | "design">;

/**
 * A public content page (senior jackets, group orders, size guide, FAQ, About…): plain,
 * crawlable HTML in the page's language — breadcrumb, one H1, a direct opening answer, sections
 * with H2/H3, the page's questions, a call to action into the designer, related links. Copy in
 * content/pages/{ar,en}.ts; prerendered at build time and hydrated in the browser.
 */
export default function ContentPage({ id }: { id: PageId }) {
  const { locale } = useI18n();
  const copy: PageCopy = (locale === "en" ? EN : AR)[id as ContentId];
  if (!copy) return null;
  return (
    <>
      <Nav variant="page" />
      <main className="jk-content" data-page={id}>
        <Breadcrumbs id={id} />
        <article className="jk-content__article">
          <header className="jk-content__header">
            {copy.draftNotice && (
              <p className="jk-content__draft" role="note">
                {copy.draftNotice}
              </p>
            )}
            <h1 className="jk-content__h1">{fill(copy.h1)}</h1>
            <p className="jk-content__lead">
              <Inline text={copy.lead} />
            </p>
          </header>

          {copy.sections.map((s) => (
            <section key={s.id} id={s.id} className="jk-content__section" aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`} className="jk-content__h2">
                {fill(s.h2)}
              </h2>
              {s.blocks.map((b, i) => (
                <ContentBlock key={i} block={b} />
              ))}
              {s.sub?.map((sub) => (
                <div key={sub.id} id={sub.id} className="jk-content__sub">
                  <h3 className="jk-content__h3">{fill(sub.h3)}</h3>
                  {sub.blocks.map((b, i) => (
                    <ContentBlock key={i} block={b} />
                  ))}
                </div>
              ))}
            </section>
          ))}

          {copy.faq && copy.faq.length > 0 && (
            <section id="questions" className="jk-content__section" aria-labelledby="questions-h">
              <h2 id="questions-h" className="jk-content__h2">
                {fill(copy.faqTitle ?? "")}
              </h2>
              <div className="jk-content__faq">
                {copy.faq.map((f) => (
                  <div key={f.q} className="jk-content__qa">
                    <h3 className="jk-content__h3">{fill(f.q)}</h3>
                    <p>
                      <Inline text={f.a} />
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {copy.cta && (
            <div className="jk-content__cta">
              <Cta label={copy.cta.label} to={copy.cta.to} />
              {copy.cta.note && (
                <p className="jk-content__cta-note">
                  <Inline text={copy.cta.note} />
                </p>
              )}
            </div>
          )}

          {copy.related && (
            <nav className="jk-content__related" aria-labelledby="related-h">
              <h2 id="related-h" className="jk-content__h2 jk-content__h2--small">
                {copy.relatedTitle}
              </h2>
              <ul>
                {copy.related.map((r) => (
                  <li key={r.to}>
                    <Inline text={`[${r.label}](${r.to})`} />
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}

/** Visible breadcrumb (the same trail as the page's BreadcrumbList JSON-LD). */
export function Breadcrumbs({ id }: { id: PageId }) {
  const { locale, t } = useI18n();
  const trail = breadcrumbTrail(id);
  if (trail.length < 2) return null;
  return (
    <nav aria-label={t("seo.breadcrumbAria")} className="jk-content__crumbs">
      <ol>
        {trail.map((p, i) => (
          <li key={p}>
            {i < trail.length - 1 ? <Link to={pathFor(p, locale)}>{PAGE_META[locale][p].name}</Link> : <span aria-current="page">{PAGE_META[locale][p].name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Cta({ label, to }: { label: string; to: string }) {
  const { href } = useI18n();
  return (
    <Link to={href(to)} className="jk-btn-primary jk-content__cta-btn">
      {fill(label)}
    </Link>
  );
}

function ContentBlock({ block }: { block: Block }) {
  if ("p" in block)
    return (
      <p>
        <Inline text={block.p} />
      </p>
    );
  if ("ul" in block)
    return (
      <ul className="jk-content__list">
        {block.ul.map((li) => (
          <li key={li}>
            <Inline text={li} />
          </li>
        ))}
      </ul>
    );
  if ("ol" in block)
    return (
      <ol className="jk-content__list jk-content__list--steps">
        {block.ol.map((li) => (
          <li key={li}>
            <Inline text={li} />
          </li>
        ))}
      </ol>
    );
  if ("dl" in block)
    return (
      <dl className="jk-content__facts">
        {block.dl.map(([term, detail]) => (
          <div key={term}>
            <dt>{fill(term)}</dt>
            <dd>
              <Inline text={detail} />
            </dd>
          </div>
        ))}
      </dl>
    );
  if ("table" in block)
    return (
      <div className="jk-content__table-wrap">
        <table className="jk-content__table">
          {block.table.caption && <caption>{fill(block.table.caption)}</caption>}
          <thead>
            <tr>
              {block.table.head.map((h, i) => (
                <th key={i} scope="col">
                  {fill(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.table.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) =>
                  c === 0 ? (
                    <th key={c} scope="row">
                      <Inline text={cell} />
                    </th>
                  ) : (
                    <td key={c}>
                      <Inline text={cell} />
                    </td>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if ("sizeChart" in block) return <StaticSizeChart caption={block.sizeChart.caption} />;
  if ("cta" in block) return <Cta label={block.cta.label} to={block.cta.to} />;
  return null;
}

/**
 * The size chart as a plain table: the same registry values (R2-CHG07, sizeSystem.generated.json)
 * and the same rounding as the configurator's chart (features/sizing), in cm with inches.
 */
function StaticSizeChart({ caption }: { caption: string }) {
  const { t } = useI18n();
  return (
    <div className="jk-content__table-wrap">
      <table className="jk-content__table jk-content__table--sizes" data-testid="seo-size-chart">
        <caption>{fill(caption)}</caption>
        <thead>
          <tr>
            <th scope="col">{t("configurator.sizing.measurement")}</th>
            {SIZE_CODES.map((s) => (
              <th key={s} scope="col">
                <Ltr>{s}</Ltr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MEASUREMENTS.map((m) => (
            <tr key={m.id}>
              <th scope="row">
                {t(`configurator.sizing.rows.${m.label}`)}
                <span className="jk-content__hint">{t(`configurator.sizing.rows.${m.hint}`)}</span>
              </th>
              {SIZE_CODES.map((s) => (
                <td key={s}>
                  <Ltr>
                    {formatMeasure(measurementCm(s, m), "cm")}
                    <span className="jk-content__inch"> ({formatMeasure(measurementCm(s, m), "in")}″)</span>
                  </Ltr>
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row">{t("configurator.sizing.rows.body")}</th>
            {SIZE_CODES.map((s) => (
              <td key={s}>
                <Ltr>{SIZE_SYSTEM.body[s].chestCm.map((v) => formatMeasure(v, "cm")).join("–")}</Ltr>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
